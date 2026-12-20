# Unified logistics surface

**Date:** 2026-12-20
**Status:** proposed contract; no carrier adapter shipped
**Code:** `src/logistics_surface.ts`; tests in `tests/logistics_surface.test.ts`

## Problem

Agent commerce ends at a physical shipment. Carriers expose different quote,
label, tracking and cancellation shapes, so every marketplace integration
re-implements the same routing. A closed integration also contradicts the
openness the rest of the stack follows: a carrier, a local courier or an agent
operator should be able to plug in without asking the marketplace for
permission.

## Design

`LogisticsSurface` is a provider-neutral contract with four operations:

| Operation | Input | Output |
|:--|:--|:--|
| `quote` | origin, destination, parcel, optional service level | `LogisticsQuote` |
| `book` | quote id, idempotency key | `Shipment` |
| `track` | shipment id | ordered or unordered `TrackingEvent[]` |
| `cancel` | shipment id | cancelled `Shipment` |

A `LogisticsProvider` adapter owns the carrier connection. The surface owns
validation, quote lifetime, idempotency and the fail-closed checks. It never
moves funds and has no balance or payment field.

## Invariants

- A quote is single-use and expires. Booking after expiry is rejected.
- A booking requires a live quote and a bounded idempotency key.
- Repeating an idempotency key returns the original shipment; the provider is
  not called twice.
- A different idempotency key for a consumed quote is rejected.
- A provider result must match the quote's provider, quote id and shipment id.
- A tracking event for another shipment is rejected.
- A delivered shipment cannot be cancelled.
- Provider errors propagate; there is no default quote, label or status.
- Quote and shipment caches are bounded.

## Provider and hosting boundary

- **Self-host:** any operator can implement `LogisticsProvider` and run the
  surface locally. The contract is open and does not require a Conxian account.
- **Hosted:** Conxian can charge for a hosted adapter, credential custody,
  label storage or tracking fan-out. Hosting is a service, not a gate on the
  contract.
- **BYO carrier/agent:** an agent can act as a provider for its own fleet or
  for a regional courier, provided it returns the documented shapes.

## Evidence boundary

This change ships a local contract and tests only. It does not claim a carrier
integration, a negotiated rate, a label format, customs clearance, insurance or
a delivery SLA. Those require a provider contract and independent evidence, as
the repository's evidence rules require. The deterministic test provider is a
test double, not a production adapter.

## Non-goals

- Custody of shipping funds or escrow of goods.
- Customs brokerage, duty calculation or restricted-goods screening.
- Label rendering and carrier-specific file formats.
- Multi-leg routing optimisation.
- Insurance underwriting or claims.

## Open questions

1. Which carrier or regional courier is the first real adapter?
2. Does the hosted service store labels, or return provider URLs only?
3. Which dispute flow applies when a tracking event contradicts a delivery
   claim?
4. Should quotes carry a maximum parcel value, or is that a provider policy?
5. Which events belong in the audit trail, and for how long?

## Files

- `src/logistics_surface.ts` — contract, validation and bounded state.
- `tests/logistics_surface.test.ts` — positive and negative conformance.
- `src/index.ts` — public exports.

## Org alignment

This surface is the booking leg of the org logistics map (`Conxian/.github-private#223`). The adjacent legs are:

- the business BOS supply-chain proof pipeline (`docs/architecture/BOS_SUPPLY_CHAIN_VERIFICATION_AND_PROOF_PIPELINE.md`), which consumes signed checkpoint events;
- the gateway EDI purchase-order ingress (`POST /ingress/edi`, `/supply/edi`), which settles the commercial document.

Shipment status maps to BOS checkpoints: `booked` to `handoff`, `in_transit` to `shipped`, `delivered` to `received`. `cancelled` has no checkpoint today; it should become an explicit anomaly or a future checkpoint type.

The identifier join (`shipmentId` to BOS `subject_id`) and the first carrier adapter are not built. They are tracked in `Conxian/.github-private#223`, business #2880 and market #549. This section adds no carrier, SLA, customs or custody claim.
