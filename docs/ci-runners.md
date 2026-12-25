# CI runners

GitHub Actions jobs run on self-hosted Apple silicon Mac minis, except the two GitHub-hosted `ubuntu-24.04` OIDC jobs described below (`docs.yml:deploy` for GitHub Pages and `publish_npm.yml:publish` for npm trusted publishing).

```yaml
runs-on: [self-hosted, macOS, ARM64]
```

Register each machine with those labels. GitHub's default self-hosted macOS ARM64 labels already match. Jobs on the minis never call `apt` or `sudo`; install tools on the machine before it accepts jobs.

## Required software

| Tool | Why |
| --- | --- |
| GitHub Actions runner 2.327.1 or newer | Node 24 actions (`actions/checkout@v7`, `actions/setup-node@v7`, artifact v7/v8) |
| Labels `self-hosted`, `macOS`, `ARM64` | Job targeting |
| Xcode Command Line Tools | Git and clang |
| Homebrew `gnu-tar` (`gtar` in `/opt/homebrew/bin` or `/usr/local/bin`) | `actions/upload-pages-artifact` archives with GNU tar on macOS; `docs.yml:build` invokes `.github/actions/playwright-browsers`, which runs `sh .github/scripts/macos-path.sh` to prepend those dirs to `$GITHUB_PATH` before checking `gtar` |
| Homebrew `zstd` | Archive extraction support on the runner |
| `shasum` | Release artifact digests (`/usr/bin/shasum`) |
| Writable `$RUNNER_TEMP` | Script scratch files (Node `mkdtemp`) |
| Network to GitHub and npm | Checkout, package install, Playwright downloads, artifact upload |

Node 24 (which ships bundled npm >= 11.5.1 required for OIDC trusted publishing) and Bun 1.4.4 are provisioned by the workflows (`actions/setup-node` and `oven-sh/setup-bun`). No separate global `npm@11.6.1` reinstall is needed. They do not need to be preinstalled, but the runner user must be able to write the Actions tool cache.

`actions/setup-node` uses `package-manager-cache: false` and `oven-sh/setup-bun` uses `no-cache: true` in every workflow (`tests.yml`, `docs.yml`, and `publish_npm.yml`). Local download caches already persist on the minis; uploading shared caches to GitHub caused required checks to stall in post-job cleanup after validation passed. Keep the local cache and `bun install --frozen-lockfile`, and avoid archiving machine-wide caches as part of each job. [setup-node documents the explicit opt-out](https://github.com/actions/setup-node#caching-global-packages-data).

Keep the runner online under a regular user. Do not run jobs as root.

The repository and runner group must allow these self-hosted machines for build, test, validate, and smoke jobs. OIDC must stay enabled so the GitHub-hosted `docs.yml:deploy` and `publish_npm.yml:publish` jobs can mint ID tokens.

## Playwright and browser suites

Playwright browser tests (`test:browser`, `docs:smoke`) run on CI, docs, and npm release workflows using the `.github/actions/playwright-browsers` composite action on the Mac minis. That action runs `sh .github/scripts/macos-path.sh`, enables full keyboard navigation (`defaults write NSGlobalDomain AppleKeyboardUIMode -int 2`), installs `chromium` and `webkit` with `playwright install --only-shell` (without `--with-deps`, reusing the on-disk `~/Library/Caches/ms-playwright` cache — do not wrap that directory in `actions/cache`), and clears macOS quarantine attributes with `xattr -cr` whenever new binaries are downloaded.

- **`tests.yml:verify`:** runs `sh .github/scripts/start-test-audio.sh && bun run test:browser` in parallel with `lint`, `typecheck`, `node --test` script tests, `coverage`, `size && pack:check`, and `bun audit --audit-level=high`.
- **`docs.yml:build` and `docs.yml:smoke`:** `build` runs `bun run docs:smoke` against the exported static site; after `deploy` on `main`, `smoke` runs `bun run docs:smoke` against `DOCS_URL=https://bloxwap.github.io/haptic/`.
- **`publish_npm.yml:validate`:** runs `sh .github/scripts/start-test-audio.sh && bun run test:browser` and `bun run docs:smoke` in parallel after building the library and docs.

Only the old Ubuntu Playwright/registry check in `publish_npm.yml:publish` and the removed `.github/workflows/registry_smoke.yml` workflow are absent. When running browser suites locally (`bun run test:browser`, `bun run docs:smoke`) on macOS 14+, enable System Settings → Keyboard → Keyboard navigation (or `defaults write NSGlobalDomain AppleKeyboardUIMode -int 2`) and ensure Core Audio has a reachable output for debug-audio checks.

## npm trusted publishing

`publish_npm.yml:publish` runs on GitHub-hosted `ubuntu-24.04` because [npm trusted publishing requires GitHub-hosted runners](https://docs.npmjs.com/trusted-publishers/) (`docs.yml:deploy` is the only other `ubuntu-24.04` job). Validation and the org security scan run in parallel on the Mac minis before the `npm-release` approval gate. `validate` runs `node .github/scripts/release-check.mjs`, installs with `bun install --frozen-lockfile`, builds the package once (`bun run build`), runs `lint`, `typecheck`, `node --test` script tests, `coverage`, `size && pack:check`, `bun audit --audit-level=high`, `docs:build`, and `docs:check:snippets` in parallel, installs Playwright browsers (`chromium webkit`), runs `start-test-audio.sh && test:browser` and `docs:smoke` in parallel, packs once with `npm run pack:haptic` (`--ignore-scripts`), records `SHA256SUMS`, and uploads the `npm-package` artifact.

`publish` checks out the immutable `commit_sha` output from `validate` via a sparse shallow checkout (`.github/scripts/check-publish-auth.mjs`, `.github/scripts/sha256.sh`), verifies Node 24's bundled npm is `>= 11.5.1` (no global `npm@11.6.1`, no Bun/workspace install, and no Playwright/registry smoke), checks OIDC credentials (`contents: read` and `id-token: write`), downloads the `npm-package` artifact, verifies its SHA-256 against both `SHA256SUMS` and `validate`'s out-of-band `tarball_sha256` output, and publishes with `--access public --tag "$DIST_TAG" --provenance --ignore-scripts` through OIDC trusted publishing. It does not repack the tarball.

Create the GitHub `npm-release` environment and configure required reviewers in repository settings. The workflow references that environment, but YAML alone does not enable approval protection. Keep the Trusted Publisher for `@bloxwap/haptic` bound to organization **bloxwap**, repository **haptic**, workflow filename **publish_npm.yml**, environment **npm-release**, with direct publishing allowed. Keep the workflow filename unchanged. `@bloxwap/haptic@0.5.0` already published this way with SLSA provenance, and the transitional `NPM_TOKEN` fallback has been removed. The auth check requires GitHub Actions OIDC credentials; token-only commands such as `npm whoami`, collaborator checks, `npm deprecate`, and `npm access` still require separate token authentication.

## GitHub Pages

Documentation workflow runs trigger on pull requests, pushes to `main` touching docs/package/lockfile/workflow paths, and `workflow_dispatch`. The `build` job runs on `[self-hosted, macOS, ARM64]`, inlines `dorny/paths-filter` on same-repo PRs (preserving the required check name while skipping irrelevant PRs), builds the library (`bun run build`), runs `bun run docs:build` (which runs `check-export.mjs` via `postbuild`) and `bun run docs:check:snippets` in parallel, installs Playwright browsers via `.github/actions/playwright-browsers` (which runs `macos-path.sh` so Homebrew `gtar` is on `PATH`), and runs `bun run docs:smoke`. On non-PR runs, `build` verifies `command -v gtar` and uploads `apps/docs/out` with `actions/upload-pages-artifact`.

The `deploy` job runs on GitHub-hosted `ubuntu-24.04` (on `main` only, gated on parallel `build` and `security` jobs) with `pages: write` and `id-token: write`, using `actions/configure-pages` and `actions/deploy-pages`. After `deploy`, the post-deploy `smoke` job runs on `[self-hosted, macOS, ARM64]` and executes `bun run docs:smoke` against `DOCS_URL=https://bloxwap.github.io/haptic/`.

Tests (`verify` with inlined `dorny/paths-filter` on same-repo PRs) and Documentation keep a per-ref concurrency group. `cancel-in-progress` is true for pull requests only, so superseded PR jobs free the minis and a later push does not abort an in-flight Pages deploy.
