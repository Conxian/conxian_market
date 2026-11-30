# Release process

## Version authority

`package.json` is the only version authority for `@conxian/market-sdk`. A release tag is `vX.Y.Z` and must equal the `package.json` version at the tagged commit.

## Preflight

1. Merge all intended changes into `main` through review.
2. Update `package.json` and `CHANGELOG.md`; the changelog must contain a dated `## [X.Y.Z]` section.
3. Run `npm run typecheck`, `npm test`, and the distribution build.
4. Confirm the `release` environment exists and the publication workflow is pinned to immutable action SHAs.

## Publication

The `.github/workflows/publish.yml` workflow runs in the protected `release` environment. It publishes only after the environment gate is satisfied.

```bash
git tag -a vX.Y.Z -m "Release vX.Y.Z"
git push origin vX.Y.Z
```

Verify the registry result:

```bash
npm view @conxian/market-sdk@X.Y.Z version dist.integrity
```

Record the registry integrity value and the workflow run URL in the release notes.

## Rollback and recovery

Published npm versions are immutable in practice. Do not reuse a version number.

1. Stop promotion and mark the affected GitHub Release as a pre-release.
2. Deprecate the bad version with a reason:
   ```bash
   npm deprecate @conxian/market-sdk@X.Y.Z "Defective release; use X.Y.(Z+1)"
   ```
3. Cut a corrective patch `vX.Y.(Z+1)` from reviewed `main` and publish it through the same gate.
4. If consumers cannot upgrade immediately, document the last known-good version and the migration step in the release issue.
5. Unpublishing is a last resort and requires the release owner plus an npm policy check; deprecation is the default.

Owner: Market release owner. Verification: `npm view` integrity for the corrective version and a clean install from the public registry.
