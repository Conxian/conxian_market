# 2026-10-19 — Candidate verification boundary

- BitVM3 research input now fails closed until a qualified cryptographic backend exists; no metadata-based trust or challenge-cost guarantee.
- Preserve the research and public adapter API; restore the trusted dev branch policy and add adversarial verifier/SDK fixtures.

# Changelog

All notable changes to the Conxian Market SDK (`@conxian/market-sdk`) project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0](https://github.com/Conxian/conxian_market/compare/v0.2.4...v0.3.0) (2026-12-17)


### ⚠ BREAKING CHANGES

* **sdk:** split MIT SDK and AGPL settlement package ([#278](https://github.com/Conxian/conxian_market/issues/278))

### Features

* **dlc:** derive dlcCetAvailable from the gateway capability manifest ([3a1bd1e](https://github.com/Conxian/conxian_market/commit/3a1bd1e70d9bd7b1589f7ae043cacb60ef531a08))
* **dlc:** derive dlcCetAvailable from the gateway capability manifest ([e6157f4](https://github.com/Conxian/conxian_market/commit/e6157f4388b279367c766e58c58e65261495bb69))
* **dlc:** real CET client path + capability-gated settlement (Phase 3) ([c1eee08](https://github.com/Conxian/conxian_market/commit/c1eee08342df8a32ee36559927ccdf3efa41f1d5))
* **dlc:** real CET client path + capability-gated settlement (Phase 3) ([8626b2b](https://github.com/Conxian/conxian_market/commit/8626b2be54e5859147a068ceaaca2f42e88882a2))
* **fee:** implement the ADR-007 two-product rate model end to end ([0458856](https://github.com/Conxian/conxian_market/commit/0458856004b2bd7220aa52b51d8f7a90195ebcfa))
* **financing:** capped revenue-share assignment + non-dilutive sats research ([e31b9f8](https://github.com/Conxian/conxian_market/commit/e31b9f817d4e95eebbf0dfbd5df860730a9ad533))
* **financing:** capped revenue-share assignment + non-dilutive sats research ([4551b5a](https://github.com/Conxian/conxian_market/commit/4551b5af3dc7c4d9e7f427d42ef30b9ca95c8b2e))
* **financing:** prepaid-credit ledger + expanded Bitcoin grants research ([f49a6fe](https://github.com/Conxian/conxian_market/commit/f49a6fee97b963af9074b096beca4f00236188ae))
* **financing:** prepaid-credit ledger + expanded Bitcoin grants research ([ec93b60](https://github.com/Conxian/conxian_market/commit/ec93b60e47c7a19515955135afed0b9b3d37ac6d))
* **market:** add x402 v2 structural binding check ([#176](https://github.com/Conxian/conxian_market/issues/176)) ([b9978a5](https://github.com/Conxian/conxian_market/commit/b9978a583776d5d4635013d6cbcaa31c5dd10115))
* **market:** implement M2M auth follow-ups (EdDSA, agent binding, authn stage, JWKS) ([fb4bf82](https://github.com/Conxian/conxian_market/commit/fb4bf82966857192b205341d7333cd725b2b73c7))
* **market:** implement M2M auth follow-ups (EdDSA, agent binding, authn stage, JWKS) ([b7d1c7c](https://github.com/Conxian/conxian_market/commit/b7d1c7c59280b580cf085fc2fb47309843444f77))
* **market:** M2M service authentication + framework research ([ac88b90](https://github.com/Conxian/conxian_market/commit/ac88b908e4ae53de2aa552da445a5518d1f56195))
* **market:** M2M service authentication + framework research ([b3ec06a](https://github.com/Conxian/conxian_market/commit/b3ec06a4bc5399db18ffb701d9ce93a87c136e45))
* **market:** re-home protocol fee destination to TREASURY-VAULT (P0-7) ([716182b](https://github.com/Conxian/conxian_market/commit/716182b7caa566563c8b6b87d6d36d0fa8b32908))
* **market:** verify ALEX adapter against deployed mainnet contract ([e29b6c0](https://github.com/Conxian/conxian_market/commit/e29b6c05cc9c020e93f47539f67d6ee40d9d0463))
* **market:** verify the ALEX adapter against deployed mainnet contract ([53c5c5f](https://github.com/Conxian/conxian_market/commit/53c5c5f962aa11933f98f33deb5608a4114db2c4)), refs [#419](https://github.com/Conxian/conxian_market/issues/419)
* **market:** verify the organization M2M service JWTs (org contract interop) ([5c377c1](https://github.com/Conxian/conxian_market/commit/5c377c1973ea280b6fbee9cdba5fb1a97424f5a5))
* **market:** verify the organization M2M service JWTs (org contract interop) ([64481f1](https://github.com/Conxian/conxian_market/commit/64481f118f861de402c0cea9543e457ea634576e))
* **market:** x402 v2 structural binding check ([#176](https://github.com/Conxian/conxian_market/issues/176)) ([c85efb5](https://github.com/Conxian/conxian_market/commit/c85efb5f201342842cb19b4177bb735f3e3ee047))
* **mpp:** bridge Machine Payments Protocol onto the x402 escrow gate ([#371](https://github.com/Conxian/conxian_market/issues/371)) ([ea013e2](https://github.com/Conxian/conxian_market/commit/ea013e28af4577b7a5df0fb3b414b750898b9969))
* **policy:** sanction agent/ and openhands/ as ordinary dev routes ([b914440](https://github.com/Conxian/conxian_market/commit/b914440d62ba8c65f945d03783814a3bb6391a73))
* **policy:** sanction agent/ and openhands/ as ordinary dev routes ([e2cdf72](https://github.com/Conxian/conxian_market/commit/e2cdf725a4c4858c37bb461594ee5ae7ab69b238))
* **pricing:** add Paystack cost model and fully-loaded COGS floor ([473ffa0](https://github.com/Conxian/conxian_market/commit/473ffa0a36a77459ac0154c89a0340dc43bde9a6))
* **pricing:** Paystack cost model and fully-loaded COGS floor ([176d401](https://github.com/Conxian/conxian_market/commit/176d401ea1f45f6163b0b9f7831f27ae7021f57c))
* **promotion:** sovereign machine-gated auto-promotion ([1246110](https://github.com/Conxian/conxian_market/commit/1246110579ec7e1edc2afe50b9dccc1491c3fcc6))
* **promotion:** sovereign machine-gated auto-promotion ([bad84d4](https://github.com/Conxian/conxian_market/commit/bad84d4c00af581fcbbbe372d9bee9d22db56460))
* **promotion:** sovereign machine-gated auto-promotion ([4c9f1a3](https://github.com/Conxian/conxian_market/commit/4c9f1a36f82fcb81d35ea02b463f3a7cfbc172d6))
* **promotion:** sovereign machine-gated auto-promotion ([c09f009](https://github.com/Conxian/conxian_market/commit/c09f009e9339a54c88a5fac39d62718002f40e66))
* **promotion:** sovereign machine-gated auto-promotion ([#435](https://github.com/Conxian/conxian_market/issues/435)) ([8bf2139](https://github.com/Conxian/conxian_market/commit/8bf2139ed768eb816b4e2cd3e513909e5a5343c2))
* **promotion:** sovereign machine-gated auto-promotion (no human bottleneck) ([8bf2139](https://github.com/Conxian/conxian_market/commit/8bf2139ed768eb816b4e2cd3e513909e5a5343c2))
* **release:** adopt the shared release standard ([8c35eb9](https://github.com/Conxian/conxian_market/commit/8c35eb9ef5d3fabaadc6aae2daba79a4416c8a34))
* **release:** adopt the shared release standard ([8a0aec6](https://github.com/Conxian/conxian_market/commit/8a0aec6ab73ec160ca6e86fff7870f3af7976aa0))
* **sdk:** split MIT SDK and AGPL settlement package ([#278](https://github.com/Conxian/conxian_market/issues/278)) ([2e1a68e](https://github.com/Conxian/conxian_market/commit/2e1a68ef90553afcf79b4f87e80086a040d42ece))
* **x402:** fail-closed Lightning payment verification + non-zero subscription demand ([dd7f28b](https://github.com/Conxian/conxian_market/commit/dd7f28bde12fb6f5121a41294b9eb071e7dcceaa))
* **x402:** fail-closed Lightning payment verification + non-zero subscription demand ([e501f7e](https://github.com/Conxian/conxian_market/commit/e501f7e6c1b85dea51391b693e5354b0b67695b8))
* **x402:** fail-closed replay guard + entitlement resolver contracts ([#176](https://github.com/Conxian/conxian_market/issues/176), [#159](https://github.com/Conxian/conxian_market/issues/159)) ([c5a1fa7](https://github.com/Conxian/conxian_market/commit/c5a1fa709a09dc153eb6e29f0beae860b8a9f60c))
* **x402:** fail-closed replay guard and entitlement resolver contracts ([#176](https://github.com/Conxian/conxian_market/issues/176), [#159](https://github.com/Conxian/conxian_market/issues/159)) ([b5534ab](https://github.com/Conxian/conxian_market/commit/b5534ab0c5dababe1813e204b5046c210a96676f))


### Bug Fixes

* **ci:** accept the release-please version-bump PR route into main ([f83324b](https://github.com/Conxian/conxian_market/commit/f83324b297cbf697198cc7d16021d6745014d1b3))
* **ci:** accept the release-please version-bump PR route into main ([b1d6945](https://github.com/Conxian/conxian_market/commit/b1d6945330d620f6eaaf3cb659507443c7f26dd8))
* **ci:** pin third-party workflow actions to commit SHAs ([2a06338](https://github.com/Conxian/conxian_market/commit/2a06338daf665bb1e2e6665cf8609e8370c9876f))
* **ci:** pin third-party workflow actions to commit SHAs ([d066804](https://github.com/Conxian/conxian_market/commit/d0668049efab6f7115c8afdae80558ff31f38294))
* **ci:** repair workflow YAML and Neon output binding ([#248](https://github.com/Conxian/conxian_market/issues/248)) ([0c402c2](https://github.com/Conxian/conxian_market/commit/0c402c2ef28445eab88b3e128dae7f5f02a533ef))
* **ci:** repair zero-job workflow syntax and Neon output binding ([aa24355](https://github.com/Conxian/conxian_market/commit/aa243553842c0a849369f1d1ebe0c01d4279487b))
* **ci:** restore 24h staged-to-main dwell ([d6c6cce](https://github.com/Conxian/conxian_market/commit/d6c6cce192b474e30e1ea59e7e233289cbae1781))
* **ci:** restore 24h staged-to-main dwell after [#223](https://github.com/Conxian/conxian_market/issues/223) ([4106602](https://github.com/Conxian/conxian_market/commit/41066029bc26dfc6badd7634a6a684f9d1e39e08))
* **ci:** run CI on node 26 to match the engines requirement ([bce161c](https://github.com/Conxian/conxian_market/commit/bce161c8e7e0d7fa2805f2e2e07d971583ad1ae0))
* **ci:** run CI on node 26 to match the engines requirement ([6bae4ed](https://github.com/Conxian/conxian_market/commit/6bae4ed56093393b47a89595d9944d4572a9d579))
* **ci:** stop auto-promotion from mutating immutable candidate refs ([4d7cdc4](https://github.com/Conxian/conxian_market/commit/4d7cdc4c325002a3f5391fdf2f436e5b980c3d30))
* **ci:** stop auto-promotion from mutating immutable candidate refs ([dc7e309](https://github.com/Conxian/conxian_market/commit/dc7e30957cbe3e7101bba41ea1df7f03b630655d))
* **deps:** migrate to zod@4 and regenerate lockfile ([87565a0](https://github.com/Conxian/conxian_market/commit/87565a086f5eaa051b1a8c1addd25bc3ce5d18e1))
* **deps:** raise the vite resolution to the patched 8.3.7 line ([de06f24](https://github.com/Conxian/conxian_market/commit/de06f24703accce950c2195831849f2443fffa2e))
* **deps:** raise the vite resolution to the patched line ([256f80e](https://github.com/Conxian/conxian_market/commit/256f80e17fdd73c96a088fa6aa3cfac6b74b7519))
* **deps:** raise the vite resolution to the patched line ([cd775d0](https://github.com/Conxian/conxian_market/commit/cd775d0d4465929c84c242f88c23b35f698bddec))
* **fee:** single canonical fee model (ADR-005); align docs with implementation ([0a39dba](https://github.com/Conxian/conxian_market/commit/0a39dba893fb584909efd7864c84abd13db1ef53))
* **financing:** remove duplicated grant/prepaid docs; point to canonical private sources ([e96b09f](https://github.com/Conxian/conxian_market/commit/e96b09f47bc8afdfc3c092bc1ab198ea14cced79))
* **financing:** remove duplicated grant/prepaid docs; point to canonical private sources ([2078679](https://github.com/Conxian/conxian_market/commit/20786793ee9f394b00e148ea2b6140671b5004dd))
* **gate:** remove rogue 'jules' prefix and checklist exemptions ([f17b111](https://github.com/Conxian/conxian_market/commit/f17b111b0c045a0da98ad74cb5ca2fea1497f30f))
* **market:** remove polynomial ReDoS in M2M auth helpers ([00dd188](https://github.com/Conxian/conxian_market/commit/00dd18817329078511fae040f0f9e824e01a7647))
* **market:** remove polynomial ReDoS in M2M auth helpers ([b97634a](https://github.com/Conxian/conxian_market/commit/b97634a8d66edb0a7b3719d8197a22b969835408))
* **market:** resolve github-code-quality findings in resolveIssueFallback ([2f32f18](https://github.com/Conxian/conxian_market/commit/2f32f18446738ace95fcaa68feb7cbb6002602dc))
* **market:** resolve github-code-quality findings in resolveIssueFallback ([3b62f54](https://github.com/Conxian/conxian_market/commit/3b62f54197a7e7a6add8e9b8aa3d6c6492a416c2))
* **privacy:** redact internal infrastructure identifiers ([8010138](https://github.com/Conxian/conxian_market/commit/8010138691a8c8c94f3998ab67b07eaad8a932e7))
* **privacy:** redact internal infrastructure identifiers ([f43009d](https://github.com/Conxian/conxian_market/commit/f43009d8248cea536ced69a14bc9338f79d8b538))
* **promotion:** enable auto-merge instead of an admin merge ([7693674](https://github.com/Conxian/conxian_market/commit/7693674fe9b865d011ca8352ba39d6cef9a07e5c))
* **promotion:** enable auto-merge instead of an admin merge ([a73fedf](https://github.com/Conxian/conxian_market/commit/a73fedf0b8e1fe3375d7a83d3e157959dff9e657))
* **release:** gate npm publication through the release environment ([f3e3e65](https://github.com/Conxian/conxian_market/commit/f3e3e652202eafaa0bf98b3b166f5a86844c79f7))
* **release:** gate npm publication through the release environment ([e6f3bca](https://github.com/Conxian/conxian_market/commit/e6f3bca70aea805aff13f7b77bd24b005714e36d))
* **release:** pin the shared standard with artifact staging ([c0e4c46](https://github.com/Conxian/conxian_market/commit/c0e4c46ee5358b74ee2216ae79d5f066b72ca105))
* **release:** pin the shared standard with artifact staging ([564563c](https://github.com/Conxian/conxian_market/commit/564563c269efa83b920ce6184ca4a8cf44210d47))
* **release:** pin the shared standard with artifact staging ([60bdaa5](https://github.com/Conxian/conxian_market/commit/60bdaa52ec6f51a5b4aa36d0c59b41552a71d5e4))
* **release:** pin the shared standard with artifact staging ([0cd2ac7](https://github.com/Conxian/conxian_market/commit/0cd2ac7bf5c4d4082127472631c6d5b84cb9be60))
* **release:** pin the shared standard with artifact staging ([7b49b57](https://github.com/Conxian/conxian_market/commit/7b49b57950d6e7a6e4aee7d29b83fd9f7fef2d68))
* **release:** pin the shared standard with artifact staging ([99c4091](https://github.com/Conxian/conxian_market/commit/99c40917c04d374590dba0095e28cd745d645337))
* **sdk:** declare DOM lib and node types so TS 7 typecheck resolves global fetch/crypto ([7b9072c](https://github.com/Conxian/conxian_market/commit/7b9072c7142d2589ec4f8cfa0af0d7a8e636e9ff))
* **zse:** remove RESTRICTED financing doc from the public repo ([2b03ccc](https://github.com/Conxian/conxian_market/commit/2b03ccc6b5452a8c87c5ba82199d4396fb3d655e))
* **zse:** remove RESTRICTED financing doc from the public repo ([76a1f71](https://github.com/Conxian/conxian_market/commit/76a1f71e6b910c84f49201366d3de6f34ad8f3f2))

## [Unreleased]

### Added
- Bounded authenticated Gateway/Nexus registration diagnostics for SDK callers and the noninteractive CLI, with strict wire contracts, redacted errors, whole-response deadlines and no operation grants.
- An explicit x402 v2 HTTP/MCP wire profile with schemas, types, bounded UTF-8/base64 codecs and conformance tests. Payment, signature, registry and settlement verification remain separate integrations.
- A fail-closed `ReplayGuard` that consumes an independently verified payment claim identifier and rejects a second consumption inside a bounded window (in-memory only; durable replay protection remains a provider concern).
- A fail-closed `resolveClientEntitlement` contract that resolves a purchased entitlement through an optional provider resolver and degrades to the UNVERIFIED ObserverOnly baseline otherwise.

### Fixed
- x402 v2 optional/null field compatibility, server extension envelopes, resource discovery bounds, settlement amount/diagnostics and non-terminal pending-settlement validation. These remain unverified wire claims.
- CLI/source guidance and the historical GAP-02 test runner now distinguish local conformance from provider, payment, escrow and release evidence.

## [0.2.4] - 2026-10-03

### Fixed
- **Broken Node ESM build**: `0.2.3` shipped a `dist/` whose relative imports lacked the `.js` extension (e.g. `export * from "./core_types"`), because `tsconfig.json` used `moduleResolution: "bundler"` with `"type": "module"`. Every Node ESM consumer (Vitest, `node`, tooling) failed with `Cannot find module '.../dist/core_types'`. Switched to `module: "NodeNext"` + `moduleResolution: "NodeNext"` and added `.js` extensions to all relative imports.
- Added a `verify:dist` regression guard (`scripts/verify-dist.mjs`) that imports the built `dist/index.js` under Node ESM and fails fast on extensionless imports.

## [0.2.3] - 2026-10-02

### Added
- **Dynamic Hybrid Fee Floor & System Load Self-Adjustment Engine (ADR-004)**: Implemented `calculateDynamicFee`, `calculateVolumeDecayedBps`, `getRailDefaultFlatFloor`, and `projectDynamicRevenueScenario` in `src/fee_calculator.ts`.
- **Zero-Value Trap Protection**: Enforced rail-specific flat satoshi floors (`Lightning`: 10 sats, `Statechain`/`Fedimint`: 25 sats, `RGB`: 20 sats, `sBTC`/`AlexStacks`/`Babylon`: 50 sats, `EVM`: 100 sats) to protect protocol nodes against micro-payment payload resource exhaustion.
- **Logarithmic 30-Day Volume Decay Curve**: Automated base fee rate decay ($200\text{ bps} \to 150\text{ bps} \to 75\text{ bps} \to 25\text{ bps}$) for high-velocity M2M autonomous agent transactions while preserving a 10 bps minimum percentage floor.
- **Dynamic System Load Scaling**: Integrated `systemLoadFactor` ($1.0\times - 3.0\times$) to dynamically adjust settlement fees under peak network congestion and mempool load.
- **Enterprise Dedicated Pipe Subscription Capping**: Supported fee capping for enterprise subscription clients down to flat satoshi execution floors.
- **SDK Bridge Integration**: Exposed dynamic fee calculator and revenue projection tools on `ConxianMarketSDK` (`src/sdk_bridge.ts`).
- **Research & Architectural Specifications**: Created `docs/research/SESSION_71_RESEARCH_EXPANSION_AND_GAP_MATRIX.md` and `docs/adr/ADR_004_DYNAMIC_FEE_FLOOR_MODEL.md`.
- **Unit Test Coverage**: Added comprehensive unit tests in `tests/fee_calculator.test.ts` and `tests/sdk_bridge.test.ts` verifying 166 passing tests across the repository.

## [0.2.2] - 2026-09-19

### Added
- **Org-Wide SLA Positioning Strategy**: Conducted critical research and evaluation on Conxian GitHub ecosystem SLA positioning, separating immutable protocol primitives (No-SLA open-source) from B2B enterprise gateway wrappers.
- **Enterprise SLA Policy Evaluator & Exemption Engine**: Implemented `evaluateSlaPolicyAndExemptions` in `ClientInstallerEngine` (`src/client_onboarding.ts`) to evaluate tier-based SLA coverage, open-source disclaimers, support windows (NBD vs. 2h Ack), and statutory exemptions (force majeure, L1 halts, TEE deprecations).
- **SDK Bridge Integration**: Wired `evaluateSlaPolicyAndExemptions` onto `ConxianMarketSDK` (`src/sdk_bridge.ts`) and re-exported types in `src/index.ts`.
- **Research Expansion Matrix**: Created `docs/research/SESSION_69_RESEARCH_EXPANSION_AND_GAP_MATRIX.md` detailing the SLA positioning strategy, gap register, and weighted candidate scoring matrix.
- **Unit Test Coverage**: Added dedicated unit test suite in `tests/client_onboarding_sla_policy.test.ts` verifying 132 passing tests.

## [0.2.1] - 2026-09-17

### Added
- **Autonomous ERC-8183 Escrow Reconciliation**: Implemented `reconcileJobCardEscrow` in `JobCardEscrowEngine` (`src/job_card_escrow.ts`) to validate CJCS job card states against expected status and on-chain escrow states.
- **Non-Custodial Settlement Proof Verification**: Implemented `verifyNonCustodialSettlementProof` in `SettlementOrchestrator` (`src/settlement.ts`) to verify TEE, ZK, and SPV attestation proofs without central hub private key usage.
- **SDK Bridge Wiring**: Wired `reconcileJobCardEscrow` and `verifyNonCustodialSettlementProof` into `ConxianMarketSDK` (`src/sdk_bridge.ts`) and exported interface types in `src/index.ts`.
- **Research Expansion Matrix**: Created `docs/research/SESSION_65_RESEARCH_EXPANSION_AND_GAP_MATRIX.md` with issue mapping and weighted candidate scoring matrix.
- **Unit Test Suite Expansion**: Added unit tests in `tests/job_card_escrow.test.ts` and `tests/settlement.test.ts` verifying 117 passing tests.

## [0.2.0] - 2026-09-16

### Added
- Master Reconnaissance & Architecture Review in Session 64.
- `verifyDomainRoutingFirewall` in `src/client_onboarding.ts` enforcing domain isolation between `conxian.org` and `conxian-labs.com`.
