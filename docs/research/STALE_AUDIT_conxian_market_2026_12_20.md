# Stale-claim audit — conxian_market (session 6 of 16)

> **Date:** 2026-12-20 | **Commit:** `0cf3632` | **Method:** current-facing docs vs code
> **Scope:** README, SECURITY, `examples/README.md`, `package.json`, `CHANGELOG.md`
> **Excluded by design:** dated changelog entries and research notes.

## Verdicts

| # | Claim | Source | Evidence | Verdict | Action |
|:--|:---|:---|:---|:---|:---|
| 1 | "Source version: 0.2.4" | README | `package.json` 0.3.0; `CHANGELOG` 0.3.0 (2026-12-17) | **Stale** | Fixed to 0.3.0 |
| 2 | `npm install @conxian/market-sdk@^0.2.4` | README, `examples/README.md` | 0.3.0 is released | **Stale** | Fixed to `^0.3.0` |
| 3 | "v1.0.x supported; < v1.0 unsupported" | SECURITY | Package is 0.3.0 | **Overstated** | Fixed to v0.3.x / < v0.3 |
| 4 | "Conxian … Retired (repository deleted)" | README | Org has no `Conxian` repository | Accurate | — |
| 5 | "local models, provider evidence required, no native token" | README | Consistent with the code/boundary text | Accurate | — |

## Fixed in this PR

- README: source version and install example → 0.3.0.
- `examples/README.md`: install example → `^0.3.0`.
- SECURITY: supported line → v0.3.x.

## Unverifiable without runtime/providers

- Real escrow locks, settlement finality, and provider health — need an independently
  verified provider and deployment evidence.

## Next session

`lib-conxian-core` (L3 primitives). Then `conxian-business`, the three sites, `.github`,
`.github-private`, `conxian-tenant0-access`, `dual-spiral-research-extension`,
`governance-provider`.
