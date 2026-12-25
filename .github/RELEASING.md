# Releasing @bloxwap/haptic

The first release is tracked in [#14](https://github.com/bloxwap/haptic/issues/14). Physical-device and VoiceOver certification is still pending in #9. Scoped pending-certification decisions live in [planning `*-release.json` files](planning/): [initial-release.json](planning/initial-release.json) covers `0.1.0-rc.0` and `0.1.0`; [0.2.0-release.json](planning/0.2.0-release.json) covers the imperative API release; [0.3.0-release.json](planning/0.3.0-release.json) covers the performance release; [0.4.0-release.json](planning/0.4.0-release.json) covers the invariant release; [0.5.0-release.json](planning/0.5.0-release.json) covers the native API and lifecycle release; [0.5.1-release.json](planning/0.5.1-release.json) covers the `bun.lock` and security-workflow patch; [0.6.0-release.json](planning/0.6.0-release.json) covers the performance optimization release; [0.6.1-release.json](planning/0.6.1-release.json) covers the security hardening, dependency updates, and release pipeline fixes; [0.6.2-release.json](planning/0.6.2-release.json) covers the repository health sweep, crash hardening, and bundle/CI optimizations. Each decision pins an implementation commit, requires pending-certification disclosure in the package and docs, rejects failed observations, and does not apply to later versions. Do not represent these decisions as hardware certification.

## Validate the implementation

Use Node 24 (with bundled npm `>= 11.5.1`) and Bun `1.4.4`. From a clean checkout:

```sh
bun install --frozen-lockfile
bun run build
bun run lint
bun run typecheck
node --test .github/scripts/check-publish-auth.test.mjs .github/scripts/release-check.test.mjs .github/scripts/snippets-check.test.mjs packages/haptic/bench/lib/provenance.test.mjs .github/scripts/semver.test.mjs .github/scripts/lockfiles-check.test.mjs
bun run coverage
bun run size
bun run pack:check
./node_modules/.bin/playwright install --only-shell chromium webkit
bun run test:browser
bun run docs:check
NEXT_PUBLIC_BASE_PATH=/haptic bun run docs:build
bun run docs:smoke
bun audit --audit-level=high
```

The packed-tarball check (`bun run pack:check`, implemented in `packages/haptic/scripts/pack-check.mjs`) verifies the exact sixteen allowlisted files (`dist/{index,feedback,native}.{js,cjs,d.ts,d.cts}`, `package.json`, `README.md`, `LICENSE`, `CHANGELOG.md`), publication identity (`@bloxwap/haptic`, public access, zero runtime dependencies), absence of `web-haptics` references in declarations and dangling `sourceMappingURL` comments in bundles, leading `"use client"` / `"use strict"` directives, and offline workspace ESM/CJS/SSR imports without `globalThis.navigator`. Bundle budgets exclude external React and native peers; the browser runtime has zero runtime dependencies and uses the local encoder.

Use [DEVICE_TESTING.md](DEVICE_TESTING.md) and record real observations in `planning/device-results.json`. Commit the evidence after testing. Record the tested implementation commit; the release gate requires its runtime source, build configuration, scripts, lockfiles, and manifest build fields to match the tagged source. Documentation, test reports, and version-only changes can follow that commit. Keep failed/unsupported observations explicit and investigate failures. Until those checks occur, the initial release uses the scoped decision above and keeps device results pending.

## Establish npm access and bootstrap

Run `npm login --registry=https://registry.npmjs.org` locally, then `npm whoami` and verify that account's organization role/team can publish `@bloxwap/haptic`. Check the name with `npm view @bloxwap/haptic`; HTTP 404 means unavailable publicly, not permission granted. Never put credentials in the repository or ask collaborators to send them in a conversation.

A new package needs an initial real publication before its package settings exist. Use an implementation prerelease such as `0.1.0-rc.0`, rather than consuming the intended stable version for the bootstrap. Update `packages/haptic/package.json`, the docs' workspace dependency, `bun.lock`, and changelog; commit and tag the source `v0.1.0-rc.0`. Complete all automated checks above and satisfy the recorded certification or initial release decision before bootstrapping.

Build and retain the exact reviewed artifact, recording its SHA-256:

```sh
RELEASE_TAG=v0.1.0-rc.0 node .github/scripts/release-check.mjs
npm run pack:haptic
shasum -a 256 bloxwap-haptic-0.1.0-rc.0.tgz
npm publish ./bloxwap-haptic-0.1.0-rc.0.tgz --access public --tag next
```

This local publication uses the signed-in account and its required 2FA flow. Keep the bootstrap credential local. Verify the published prerelease's identity/tarball and record that limitation in #14. Subsequent CI publications use the trusted-publishing migration below.

## Configure npm trusted publishing

Both `publish_npm.yml:publish` (for npm OIDC trusted publishing) and `docs.yml:deploy` (for GitHub Pages) run on GitHub-hosted `ubuntu-24.04`, while validation, security scanning, and browser/smoke jobs stay on the self-hosted Mac minis. [npm trusted publishing requires GitHub-hosted runners](https://docs.npmjs.com/trusted-publishers/). Publishing checks out the immutable `commit_sha` output from `validate`, verifies Node 24's bundled npm (`>= 11.5.1`), uses `contents: read` and `id-token: write`, and publishes with `--provenance --ignore-scripts` through OIDC trusted publishing. It downloads and SHA-256-verifies the exact `npm-package` tarball produced by validation against both `SHA256SUMS` and `validate`'s out-of-band digest; it does not repack it.

Create the GitHub `npm-release` environment and configure required reviewers in repository settings. The workflow references that environment, but YAML alone does not enable approval protection. Keep the Trusted Publisher for `@bloxwap/haptic` bound to organization **bloxwap**, repository **haptic**, workflow filename **publish_npm.yml**, environment **npm-release**, with direct publishing allowed. Keep the workflow filename unchanged. `@bloxwap/haptic@0.5.0` already published this way with SLSA provenance, and the transitional `NPM_TOKEN` fallback has been removed. The auth check requires GitHub Actions OIDC credentials; token-only commands such as `npm whoami`, collaborator checks, `npm deprecate`, and `npm access` still require separate token authentication.

Record verified access, environment protection, and OIDC/provenance evidence in #13. A committed workflow alone does not complete that task.

## Publish a tagged release

Commit the desired stable version, synchronize the docs dependency and `bun.lock`, date the changelog, and update release notes. Recheck device evidence after any runtime/dependency change. Merge to main, wait for Tests and Documentation to pass, tag that exact main commit (`v0.6.2` for this release), then publish its GitHub release. Prerelease versions containing a hyphen use `next`; stable versions use `latest`.

`publish_npm.yml:validate` checks out the release tag and runs `node .github/scripts/release-check.mjs`, which fails on a mismatched version, source outside main, dirty source, missing device evidence without a matching pending-certification `*-release.json` decision, already-published version, or unexpected registry response. `validate` then runs the full package, script-test, coverage, size, pack, audit, docs, and Playwright browser/smoke checks, packs once with `npm run pack:haptic`, records `SHA256SUMS`, and uploads the `npm-package` artifact alongside its out-of-band `tarball_sha256` output.

After `validate`, `security`, and the `npm-release` environment approval gate pass, `publish_npm.yml:publish` runs on GitHub-hosted `ubuntu-24.04`: it performs a sparse shallow checkout of `needs.validate.outputs.commit_sha`, verifies Node 24's bundled npm is `>= 11.5.1`, verifies GitHub Actions OIDC credentials via `.github/scripts/check-publish-auth.mjs`, downloads `npm-package`, verifies the tarball SHA-256 against both `SHA256SUMS` and `needs.validate.outputs.tarball_sha256`, and runs `npm publish ... --access public --tag "$DIST_TAG" --provenance --ignore-scripts`. The workflow ends at `npm publish`; post-publish registry checks are performed manually below.

## Recovery and final evidence

Do not retry publication blindly after a network failure. Query the exact version first. An existing immutable version cannot be overwritten. If publication succeeded but post-publish verification finds a defect, inspect the published package directly and fix defects with a new version; do not hide the failure by installing workspace source. If publication never reached npm, resolve the auth/network error and rerun the failed release workflow. Dist-tags are checked explicitly; repair a wrong tag through an authorized account or a publisher whose allowed actions include dist-tag management.

```sh
npm view @bloxwap/haptic@0.6.2 version dist-tags repository dependencies peerDependencies dist.tarball --json
DOCS_URL=https://bloxwap.github.io/haptic/ bun run docs:smoke
```

Attach the release/tag, exact npm version, tarball digest, validation/publish/docs run URLs, and device results to #14. Update docs and README release status/badges to the real published version, then close completed issues and #1 only when every prerequisite is substantiated.

### Build evidence and release-gate inputs

Record verification only after final runtime, manifest, build configuration, and lockfile changes. `node .github/scripts/release-check.mjs` (using `.github/scripts/release-inputs.mjs`) compares `packages/haptic/src`, `tsup.config.ts`, `tsconfig.json`, `packages/haptic/scripts`, `bun.lock`, `.npmrc`, `publish_npm.yml`, `.github/scripts`, and build-relevant manifest fields in root and package `package.json` against the verified commit, and confirms the target version is not yet on npm (`HTTP 404`). Metadata-only release descriptions can change after verification, but runtime, script, lockfile, or build-field changes require a new verified commit. `bun run pack:check` validates the packed tarball allowlist, manifest, directives, declarations, and offline ESM/CJS/SSR imports; if you need isolated consumer or native Metro verification for a release, run that separately against the packed tarball or published registry version.
