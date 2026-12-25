# API surface — conxian_market

Measured 2026-12-24.

No public HTTP API. This repository ships an SDK and one Clarity contract.

| Surface | Evidence |
|:---|:---|
| SDK `@conxian/market-sdk` 0.3.0 | `package.json` exports `.` → `dist/src/index.js` |
| Contract `protocol-fee-vault` | `Clarinet.toml` → `contracts/protocol-fee-vault.clar` |

`README.md` stated "Source version: 0.2.4" while `package.json` says `0.3.0`. Corrected in this
change so the two agree.

This is an inventory, not an OpenAPI contract.
