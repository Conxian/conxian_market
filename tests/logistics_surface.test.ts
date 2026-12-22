import { describe, expect, it } from "vitest";
import {
  LogisticsSurface,
  type LogisticsProvider,
  type LogisticsQuote,
  type LogisticsQuoteRequest,
  type PostalAddress,
  type Shipment,
  type TrackingEvent,
} from "../src/logistics_surface.js";

const address = (): PostalAddress => ({
  name: "Sender",
  line1: "1 Main Street",
  city: "Springfield",
  postalCode: "12345",
  countryCode: "US",
});

const request = (): LogisticsQuoteRequest => ({
  origin: address(),
  destination: address(),
  parcel: { weightGrams: 500 },
});

/**
 * In-repo carrier double. It exercises the real surface logic without a
 * network call; every failure flag is an explicit upstream failure, never a
 * silent default.
 */
class DeterministicProvider implements LogisticsProvider {
  readonly providerId = "test-carrier";
  quoteCalls = 0;
  bookCalls = 0;
  trackCalls = 0;
  cancelCalls = 0;
  failQuote = false;
  failBook = false;
  failTrack = false;
  failCancel = false;
  quoteOverride: Partial<LogisticsQuote> = {};
  events: TrackingEvent[] = [];
  private next = 0;
  private readonly booked = new Map<string, Shipment>();

  async quote(_request: LogisticsQuoteRequest, now: number): Promise<LogisticsQuote> {
    this.quoteCalls += 1;
    if (this.failQuote) throw new Error("carrier quote unavailable");
    this.next += 1;
    return {
      quoteId: `quote-${this.next}`,
      providerId: this.providerId,
      amountMinor: 1_250,
      currency: "USD",
      serviceLevel: "ground",
      expiresAt: now + 60_000,
      ...this.quoteOverride,
    };
  }

  async book(quote: LogisticsQuote, _idempotencyKey: string): Promise<Shipment> {
    this.bookCalls += 1;
    if (this.failBook) throw new Error("carrier booking unavailable");
    this.next += 1;
    const shipment: Shipment = {
      shipmentId: `shipment-${this.next}`,
      quoteId: quote.quoteId,
      providerId: quote.providerId,
      status: "booked",
      trackingNumber: `track-${this.next}`,
      createdAt: 1_000,
    };
    this.booked.set(shipment.shipmentId, shipment);
    return shipment;
  }

  async track(shipmentId: string): Promise<readonly TrackingEvent[]> {
    this.trackCalls += 1;
    if (this.failTrack) throw new Error("carrier tracking unavailable");
    return this.events.length > 0
      ? this.events
      : [{ shipmentId, status: "in_transit", at: 2_000 }];
  }

  async cancel(shipmentId: string): Promise<Shipment> {
    this.cancelCalls += 1;
    if (this.failCancel) throw new Error("carrier cancellation unavailable");
    const current = this.booked.get(shipmentId);
    if (!current) throw new Error("carrier does not know the shipment");
    const cancelled: Shipment = { ...current, status: "cancelled" };
    this.booked.set(shipmentId, cancelled);
    return cancelled;
  }
}

function setup(options: { now?: () => number; quoteTtlMs?: number; maxQuotes?: number } = {}) {
  const provider = new DeterministicProvider();
  const surface = new LogisticsSurface(provider, options);
  return { provider, surface };
}

describe("LogisticsSurface", () => {
  it("quotes a valid request and stores it", async () => {
    const { provider, surface } = setup();
    const quote = await surface.quote(request());
    expect(quote.providerId).toBe(provider.providerId);
    expect(quote.amountMinor).toBe(1_250);
    expect(surface.quoteCount).toBe(1);
  });

  it("rejects an address without a valid country code", async () => {
    const { surface } = setup();
    const bad = request();
    await expect(surface.quote({ ...bad, origin: { ...bad.origin, countryCode: "us" } }))
      .rejects.toThrow("ISO 3166-1 alpha-2");
  });

  it("rejects a non-positive parcel weight", async () => {
    const { surface } = setup();
    await expect(surface.quote({ ...request(), parcel: { weightGrams: 0 } }))
      .rejects.toThrow("positive integer");
  });

  it("rejects a quote from a different provider", async () => {
    const { provider, surface } = setup();
    provider.quoteOverride = { providerId: "other-carrier" };
    await expect(surface.quote(request())).rejects.toThrow("different provider");
  });

  it("rejects a quote that outlives the surface TTL", async () => {
    const { provider, surface } = setup({ now: () => 0, quoteTtlMs: 60_000 });
    provider.quoteOverride = { expiresAt: 120_000 };
    await expect(surface.quote(request())).rejects.toThrow("surface TTL");
  });

  it("rejects a duplicate quote identifier", async () => {
    const { provider, surface } = setup();
    provider.quoteOverride = { quoteId: "same-quote" };
    await surface.quote(request());
    await expect(surface.quote(request())).rejects.toThrow("duplicate quote identifier");
  });

  it("rejects an unknown quote", async () => {
    const { surface } = setup();
    await expect(surface.book("missing", "key-1")).rejects.toThrow("unknown logistics quote");
  });

  it("rejects an empty idempotency key", async () => {
    const { surface } = setup();
    const quote = await surface.quote(request());
    await expect(surface.book(quote.quoteId, "  ")).rejects.toThrow("idempotencyKey");
  });

  it("books once and replays the same idempotency key", async () => {
    const { provider, surface } = setup();
    const quote = await surface.quote(request());
    const first = await surface.book(quote.quoteId, "key-1");
    const second = await surface.book(quote.quoteId, "key-1");
    expect(second.shipmentId).toBe(first.shipmentId);
    expect(provider.bookCalls).toBe(1);
    expect(surface.quoteCount).toBe(0);
  });

  it("rejects a different idempotency key for a consumed quote", async () => {
    const { surface } = setup();
    const quote = await surface.quote(request());
    await surface.book(quote.quoteId, "key-1");
    await expect(surface.book(quote.quoteId, "key-2")).rejects.toThrow("unknown logistics quote");
  });

  it("rejects a booking after the quote expires", async () => {
    let now = 0;
    const { surface } = setup({ now: () => now, quoteTtlMs: 60_000 });
    const quote = await surface.quote(request());
    now = 60_001;
    await expect(surface.book(quote.quoteId, "key-1")).rejects.toThrow("expired");
  });

  it("keeps the quote available when the provider booking fails", async () => {
    const { provider, surface } = setup();
    const quote = await surface.quote(request());
    provider.failBook = true;
    await expect(surface.book(quote.quoteId, "key-1")).rejects.toThrow("booking unavailable");
    provider.failBook = false;
    const shipment = await surface.book(quote.quoteId, "key-1");
    expect(shipment.status).toBe("booked");
  });

  it("tracks a shipment and treats the latest event as authoritative", async () => {
    const { provider, surface } = setup();
    const quote = await surface.quote(request());
    const shipment = await surface.book(quote.quoteId, "key-1");
    provider.events = [
      { shipmentId: shipment.shipmentId, status: "in_transit", at: 2_000 },
      { shipmentId: shipment.shipmentId, status: "delivered", at: 3_000 },
    ];
    const events = await surface.track(shipment.shipmentId);
    expect(events).toHaveLength(2);
    await expect(surface.cancel(shipment.shipmentId)).rejects.toThrow("delivered");
  });

  it("rejects tracking events for another shipment", async () => {
    const { provider, surface } = setup();
    const quote = await surface.quote(request());
    const shipment = await surface.book(quote.quoteId, "key-1");
    provider.events = [{ shipmentId: "other", status: "in_transit", at: 2_000 }];
    await expect(surface.track(shipment.shipmentId)).rejects.toThrow("does not match");
  });

  it("cancels a booked shipment and is idempotent", async () => {
    const { provider, surface } = setup();
    const quote = await surface.quote(request());
    const shipment = await surface.book(quote.quoteId, "key-1");
    const cancelled = await surface.cancel(shipment.shipmentId);
    expect(cancelled.status).toBe("cancelled");
    const again = await surface.cancel(shipment.shipmentId);
    expect(again.status).toBe("cancelled");
    expect(provider.cancelCalls).toBe(1);
  });

  it("propagates provider tracking failures", async () => {
    const { provider, surface } = setup();
    const quote = await surface.quote(request());
    const shipment = await surface.book(quote.quoteId, "key-1");
    provider.failTrack = true;
    await expect(surface.track(shipment.shipmentId)).rejects.toThrow("tracking unavailable");
  });

  it("bounds the quote cache", async () => {
    const { surface } = setup({ maxQuotes: 1 });
    await surface.quote(request());
    await expect(surface.quote(request())).rejects.toThrow("capacity reached");
  });
});
