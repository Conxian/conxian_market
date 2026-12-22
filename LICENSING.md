# Licensing boundary

`@conxian/market-sdk` ships under a **two-tier licence model**, expressed as two
entry points in one package.

`package.json` declares `(MIT AND AGPL-3.0-or-later)` because the published tarball
contains both sets of files. A bare `MIT` declaration would be false.

| Surface | Licence | Entry point |
|---|---|---|
| **Adoption core** | **MIT** | `@conxian/market-sdk` → `src/index.ts` |
| **Settlement surface** | **AGPL-3.0-or-later** | `@conxian/market-sdk/settlement` → `src/settlement_surface.ts` |

The moat files carry an explicit `SPDX-License-Identifier: AGPL-3.0-or-later`
header. The full AGPL text is in `LICENSE-AGPL`; the MIT text is in `LICENSE`.

## Why

These modules hold the **settlement, escrow and fee enforcement** logic. The
adoption core stays MIT so it can be adopted freely (and donated to a neutral
foundation), while the server-side value capture stays defensible: anyone running
a modified moat module as a network service must offer the corresponding source
(AGPL-3.0 §13) or obtain a commercial licence from Conxian Labs.

## The rule for contributors

> If a competitor could fork the file and run it as a service to take revenue,
> it belongs in the **AGPL settlement surface**. Everything else is **MIT core**.

## The rule is enforced, not documented

`tests/license_boundary.test.ts` computes the **transitive import closure** and
fails when:

- a file links the AGPL path without carrying the AGPL header, or
- the MIT root (`src/index.ts`) reaches any AGPL module at all.

This replaced an earlier test that only checked *where files lived*. That version
passed while `src/settlement.ts`, `src/x402_facade.ts`, `src/sdk_bridge.ts`,
`src/lightning_payment.ts` and `src/mcp_402.ts` all imported AGPL modules — so the
package could not lawfully have been published as MIT, and was not.

## MIT adoption core

`agent_registry`, `client_onboarding`, `core_types`, `decentralized_systems`,
`entitlement_resolver`, `fee_calculator`, `gateway_client`, `index`, `m2m_auth`,
`market_agnostic_router`, `monitoring_watcher`, `multi_dimensional_scoring`,
`org_m2m`, `payment_costs`, `provider_discovery`, `replay_guard`,
`revenue_share_assignment`, `roundhouse_client`, `sla_engine`, `verification`,
`wire_contract`, `x402_v2_wire`.

## AGPL settlement surface

`settlement`, `settlement_surface`, `fee_product`, `treasury_report`,
`mpp_bridge`, `x402_facade`, `sdk_bridge`, `lightning_payment`, `mcp_402`, and
everything in `packages/market-settlement/src/` (`job_card_escrow`,
`protocol_fee_settlement`, `trust_tier_middleware`, `bos_yield_splitter`).

## Package boundary — #278

- `@conxian/market-sdk` — the package root is MIT: client SDK, schemas, wire
  contracts, fee *math*; donatable.
- `@conxian/market-settlement` — a separate AGPL-3.0-or-later package holding fee
  enforcement, escrow orchestration, protocol-fee accumulation and TrustTier
  gating.

The settlement surface imports the enforcement modules from
`packages/market-settlement`, so a fork of the SDK's MIT root alone cannot strip
fee enforcement: the moat modules are reachable only through the AGPL entry point.

`fee_calculator` stays pure math in the MIT core. It computes a fee; it does not
enforce payment.

## Related

`ADR-004` (dynamic fee floor), `ADR-006` (fee destination and sweep), `ADR-007`
(two-product rate model), `ADR-009` (unified pricing), `conxian-business#1790`
(revenue-safe open-source programme), `conxian-business#278`.
