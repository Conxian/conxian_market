/**
 * Provider-neutral logistics surface for agent commerce.
 *
 * The surface quotes, books, tracks and cancels shipments through a pluggable
 * `LogisticsProvider`. It never moves funds and never claims a carrier
 * integration it does not have: every result is the provider's own observation,
 * and a provider error is surfaced, not replaced by a default.
 *
 * Fail-closed invariants:
 * - a quote is single-use and expires;
 * - booking requires a live quote and a bounded idempotency key;
 * - a repeated idempotency key returns the original shipment, while a different
 *   key for a consumed quote is rejected;
 * - cancellation after delivery is rejected;
 * - unknown quote or shipment identifiers are rejected.
 *
 * The surface is process-local and in-memory. Durable booking, label rendering,
 * customs data and carrier credentials remain provider/deployment concerns.
 */
export const LOGISTICS_SURFACE_PROFILE = "conxian-logistics-surface/1" as const;

/** Default lifetime of a quote held by the surface (15 minutes). */
export const DEFAULT_LOGISTICS_QUOTE_TTL_MS = 15 * 60 * 1000;
/** Bounded capacity so a hostile caller cannot exhaust memory. */
export const DEFAULT_LOGISTICS_MAX_QUOTES = 1_000;
export const DEFAULT_LOGISTICS_MAX_SHIPMENTS = 1_000;
/** Upper bound on an identifier before it is rejected. */
export const LOGISTICS_MAX_IDENTIFIER_BYTES = 256;
/** Upper bound on a free-text address or tracking field. */
export const LOGISTICS_MAX_TEXT_BYTES = 512;

export interface PostalAddress {
  readonly name: string;
  readonly line1: string;
  readonly line2?: string;
  readonly city: string;
  readonly region?: string;
  readonly postalCode: string;
  /** ISO 3166-1 alpha-2, upper-case. */
  readonly countryCode: string;
}

export interface Parcel {
  readonly weightGrams: number;
  readonly lengthMm?: number;
  readonly widthMm?: number;
  readonly heightMm?: number;
  readonly declaredValueMinor?: number;
  /** ISO 4217, upper-case, when a declared value is present. */
  readonly currency?: string;
}

export interface LogisticsQuoteRequest {
  readonly origin: PostalAddress;
  readonly destination: PostalAddress;
  readonly parcel: Parcel;
  readonly serviceLevel?: string;
}

export interface LogisticsQuote {
  readonly quoteId: string;
  readonly providerId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly serviceLevel: string;
  /** Epoch ms after which the quote cannot be booked. */
  readonly expiresAt: number;
}

export const SHIPMENT_STATUSES = ["booked", "in_transit", "delivered", "cancelled"] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export interface Shipment {
  readonly shipmentId: string;
  readonly quoteId: string;
  readonly providerId: string;
  readonly status: ShipmentStatus;
  readonly trackingNumber?: string;
  readonly createdAt: number;
}

export interface TrackingEvent {
  readonly shipmentId: string;
  readonly status: ShipmentStatus;
  readonly at: number;
  readonly description?: string;
}

/**
 * Adapter contract. A provider is the only component that talks to a carrier;
 * the surface validates and bounds what comes back. Providers MUST reject
 * rather than invent a result when their upstream is unavailable.
 */
export interface LogisticsProvider {
  readonly providerId: string;
  quote(request: LogisticsQuoteRequest, now: number): Promise<LogisticsQuote>;
  book(quote: LogisticsQuote, idempotencyKey: string): Promise<Shipment>;
  track(shipmentId: string): Promise<readonly TrackingEvent[]>;
  cancel(shipmentId: string): Promise<Shipment>;
}

export interface LogisticsSurfaceOptions {
  /** Injectable clock for deterministic tests. */
  readonly now?: () => number;
  readonly quoteTtlMs?: number;
  readonly maxQuotes?: number;
  readonly maxShipments?: number;
}

interface StoredShipment {
  shipment: Shipment;
  readonly idempotencyKey: string;
}

function assertText(value: unknown, field: string): asserts value is string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} is required`);
  }
  if (Buffer.byteLength(value, "utf8") > LOGISTICS_MAX_TEXT_BYTES) {
    throw new Error(`${field} exceeds ${LOGISTICS_MAX_TEXT_BYTES} bytes`);
  }
}

function assertIdentifier(value: unknown, field: string): asserts value is string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} must be a non-empty identifier`);
  }
  if (Buffer.byteLength(value, "utf8") > LOGISTICS_MAX_IDENTIFIER_BYTES) {
    throw new Error(`${field} exceeds ${LOGISTICS_MAX_IDENTIFIER_BYTES} bytes`);
  }
}

function assertAddress(address: PostalAddress, field: string): void {
  if (!address || typeof address !== "object") {
    throw new Error(`${field} is required`);
  }
  assertText(address.name, `${field}.name`);
  assertText(address.line1, `${field}.line1`);
  if (address.line2 !== undefined) assertText(address.line2, `${field}.line2`);
  assertText(address.city, `${field}.city`);
  if (address.region !== undefined) assertText(address.region, `${field}.region`);
  assertText(address.postalCode, `${field}.postalCode`);
  if (typeof address.countryCode !== "string" || !/^[A-Z]{2}$/.test(address.countryCode)) {
    throw new Error(`${field}.countryCode must be an ISO 3166-1 alpha-2 code`);
  }
}

function assertPositiveInteger(value: unknown, field: string): void {
  if (!Number.isInteger(value) || (value as number) <= 0) {
    throw new Error(`${field} must be a positive integer`);
  }
}

function assertParcel(parcel: Parcel): void {
  if (!parcel || typeof parcel !== "object") {
    throw new Error("parcel is required");
  }
  assertPositiveInteger(parcel.weightGrams, "parcel.weightGrams");
  if (parcel.lengthMm !== undefined) assertPositiveInteger(parcel.lengthMm, "parcel.lengthMm");
  if (parcel.widthMm !== undefined) assertPositiveInteger(parcel.widthMm, "parcel.widthMm");
  if (parcel.heightMm !== undefined) assertPositiveInteger(parcel.heightMm, "parcel.heightMm");
  if (parcel.declaredValueMinor !== undefined) {
    if (!Number.isInteger(parcel.declaredValueMinor) || parcel.declaredValueMinor < 0) {
      throw new Error("parcel.declaredValueMinor must be a non-negative integer");
    }
    if (typeof parcel.currency !== "string" || !/^[A-Z]{3}$/.test(parcel.currency)) {
      throw new Error("parcel.currency must be an ISO 4217 code when a declared value is present");
    }
  }
}

function assertQuote(
  quote: LogisticsQuote,
  providerId: string,
  now: number,
  quoteTtlMs: number,
): void {
  if (!quote || typeof quote !== "object") {
    throw new Error("logistics provider returned no quote");
  }
  assertIdentifier(quote.quoteId, "quote.quoteId");
  if (quote.providerId !== providerId) {
    throw new Error("logistics provider returned a quote for a different provider");
  }
  if (!Number.isInteger(quote.amountMinor) || quote.amountMinor < 0) {
    throw new Error("quote.amountMinor must be a non-negative integer");
  }
  if (typeof quote.currency !== "string" || !/^[A-Z]{3}$/.test(quote.currency)) {
    throw new Error("quote.currency must be an ISO 4217 code");
  }
  assertText(quote.serviceLevel, "quote.serviceLevel");
  if (!Number.isFinite(quote.expiresAt) || quote.expiresAt <= now) {
    throw new Error("logistics quote must expire in the future");
  }
  if (quote.expiresAt > now + quoteTtlMs) {
    throw new Error("logistics quote exceeds the surface TTL");
  }
}

function assertBookedShipment(shipment: Shipment, quote: LogisticsQuote): void {
  if (!shipment || typeof shipment !== "object") {
    throw new Error("logistics provider returned no shipment");
  }
  assertIdentifier(shipment.shipmentId, "shipment.shipmentId");
  if (shipment.quoteId !== quote.quoteId) {
    throw new Error("logistics shipment does not match the booked quote");
  }
  if (shipment.providerId !== quote.providerId) {
    throw new Error("logistics shipment does not match the quote provider");
  }
  if (shipment.status !== "booked") {
    throw new Error("logistics provider must return a booked shipment");
  }
  if (!Number.isFinite(shipment.createdAt)) {
    throw new Error("shipment.createdAt must be a finite epoch millisecond value");
  }
  if (shipment.trackingNumber !== undefined) {
    assertIdentifier(shipment.trackingNumber, "shipment.trackingNumber");
  }
}

function assertTrackingEvents(events: readonly TrackingEvent[], shipmentId: string): void {
  if (!Array.isArray(events)) {
    throw new Error("logistics provider returned no tracking events");
  }
  for (const event of events) {
    if (!event || typeof event !== "object") {
      throw new Error("logistics tracking event is malformed");
    }
    if (event.shipmentId !== shipmentId) {
      throw new Error("logistics tracking event does not match the shipment");
    }
    if (!SHIPMENT_STATUSES.includes(event.status)) {
      throw new Error("logistics tracking event has an unknown status");
    }
    if (!Number.isFinite(event.at)) {
      throw new Error("logistics tracking event must carry a finite timestamp");
    }
    if (event.description !== undefined) {
      assertText(event.description, "tracking.description");
    }
  }
}

export class LogisticsSurface {
  private readonly provider: LogisticsProvider;
  private readonly now: () => number;
  private readonly quoteTtlMs: number;
  private readonly maxQuotes: number;
  private readonly maxShipments: number;
  private readonly quotes = new Map<string, LogisticsQuote>();
  private readonly shipments = new Map<string, StoredShipment>();
  private readonly bookings = new Map<string, string>();
  private readonly pendingQuotes = new Set<string>();

  constructor(provider: LogisticsProvider, options: LogisticsSurfaceOptions = {}) {
    if (!provider || typeof provider.providerId !== "string" || !provider.providerId.trim()) {
      throw new Error("logistics provider requires a non-empty providerId");
    }
    for (const method of ["quote", "book", "track", "cancel"] as const) {
      if (typeof provider[method] !== "function") {
        throw new Error(`logistics provider is missing ${method}()`);
      }
    }
    this.provider = provider;
    this.now = options.now ?? Date.now;
    this.quoteTtlMs = options.quoteTtlMs ?? DEFAULT_LOGISTICS_QUOTE_TTL_MS;
    this.maxQuotes = options.maxQuotes ?? DEFAULT_LOGISTICS_MAX_QUOTES;
    this.maxShipments = options.maxShipments ?? DEFAULT_LOGISTICS_MAX_SHIPMENTS;
    if (!(this.quoteTtlMs > 0) || !Number.isFinite(this.quoteTtlMs)) {
      throw new Error("logistics quoteTtlMs must be a positive finite number");
    }
    if (!Number.isInteger(this.maxQuotes) || this.maxQuotes < 1) {
      throw new Error("logistics maxQuotes must be a positive integer");
    }
    if (!Number.isInteger(this.maxShipments) || this.maxShipments < 1) {
      throw new Error("logistics maxShipments must be a positive integer");
    }
  }

  get providerId(): string {
    return this.provider.providerId;
  }

  get quoteCount(): number {
    return this.quotes.size;
  }

  get shipmentCount(): number {
    return this.shipments.size;
  }

  async quote(request: LogisticsQuoteRequest): Promise<LogisticsQuote> {
    if (!request || typeof request !== "object") {
      throw new Error("logistics quote request is required");
    }
    assertAddress(request.origin, "origin");
    assertAddress(request.destination, "destination");
    assertParcel(request.parcel);
    if (request.serviceLevel !== undefined) {
      assertText(request.serviceLevel, "serviceLevel");
    }

    const now = this.now();
    this.evictExpiredQuotes(now);
    if (this.quotes.size >= this.maxQuotes) {
      throw new Error("logistics quote capacity reached");
    }

    const quote = await this.provider.quote(request, now);
    assertQuote(quote, this.provider.providerId, now, this.quoteTtlMs);
    if (this.quotes.has(quote.quoteId)) {
      throw new Error("logistics provider returned a duplicate quote identifier");
    }
    this.quotes.set(quote.quoteId, quote);
    return quote;
  }

  async book(quoteId: string, idempotencyKey: string): Promise<Shipment> {
    assertIdentifier(quoteId, "quoteId");
    assertIdentifier(idempotencyKey, "idempotencyKey");

    const existingId = this.bookings.get(idempotencyKey);
    if (existingId !== undefined) {
      const existing = this.shipments.get(existingId);
      if (!existing) {
        throw new Error("logistics booking index is inconsistent");
      }
      if (existing.shipment.quoteId !== quoteId) {
        throw new Error("idempotency key already used for a different logistics quote");
      }
      return existing.shipment;
    }

    const quote = this.quotes.get(quoteId);
    if (!quote) {
      throw new Error("unknown logistics quote");
    }
    if (this.now() > quote.expiresAt) {
      this.quotes.delete(quoteId);
      throw new Error("logistics quote expired");
    }
    if (this.pendingQuotes.has(quoteId)) {
      throw new Error("logistics quote booking already in progress");
    }
    if (this.shipments.size >= this.maxShipments) {
      throw new Error("logistics shipment capacity reached");
    }

    this.pendingQuotes.add(quoteId);
    let shipment: Shipment;
    try {
      shipment = await this.provider.book(quote, idempotencyKey);
    } finally {
      this.pendingQuotes.delete(quoteId);
    }
    assertBookedShipment(shipment, quote);

    this.quotes.delete(quoteId);
    this.shipments.set(shipment.shipmentId, { shipment, idempotencyKey });
    this.bookings.set(idempotencyKey, shipment.shipmentId);
    return shipment;
  }

  async track(shipmentId: string): Promise<readonly TrackingEvent[]> {
    assertIdentifier(shipmentId, "shipmentId");
    const stored = this.shipments.get(shipmentId);
    if (!stored) {
      throw new Error("unknown logistics shipment");
    }

    const events = await this.provider.track(shipmentId);
    assertTrackingEvents(events, shipmentId);
    if (events.length > 0) {
      const latest = events.reduce((a, b) => (b.at >= a.at ? b : a));
      stored.shipment = { ...stored.shipment, status: latest.status };
    }
    return events;
  }

  async cancel(shipmentId: string): Promise<Shipment> {
    assertIdentifier(shipmentId, "shipmentId");
    const stored = this.shipments.get(shipmentId);
    if (!stored) {
      throw new Error("unknown logistics shipment");
    }
    if (stored.shipment.status === "delivered") {
      throw new Error("delivered logistics shipment cannot be cancelled");
    }
    if (stored.shipment.status === "cancelled") {
      return stored.shipment;
    }

    const cancelled = await this.provider.cancel(shipmentId);
    if (!cancelled || typeof cancelled !== "object") {
      throw new Error("logistics provider returned no cancellation");
    }
    if (cancelled.shipmentId !== stored.shipment.shipmentId ||
        cancelled.quoteId !== stored.shipment.quoteId ||
        cancelled.providerId !== stored.shipment.providerId) {
      throw new Error("logistics provider returned a different shipment");
    }
    if (cancelled.status !== "cancelled") {
      throw new Error("logistics provider did not confirm cancellation");
    }
    stored.shipment = cancelled;
    return cancelled;
  }

  private evictExpiredQuotes(now: number): void {
    for (const [quoteId, quote] of this.quotes) {
      if (now > quote.expiresAt) {
        this.quotes.delete(quoteId);
      }
    }
  }
}
