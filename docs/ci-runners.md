# CI runners

GitHub Actions jobs run on self-hosted Apple silicon Mac minis, except the npm `publish` job described below.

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
| Homebrew `gnu-tar` (`gtar` in `/opt/homebrew/bin` or `/usr/local/bin`) | `actions/upload-pages-artifact` archives with GNU tar on macOS; `docs.yml` runs `sh .github/scripts/macos-path.sh` to prepend those dirs to `PATH` before checking `gtar` |
| Homebrew `zstd` | Archive extraction support on the runner |
| `shasum` | Release artifact digests (`/usr/bin/shasum`) |
| Writable `$RUNNER_TEMP` | Script scratch files (Node `mkdtemp`) |
| Network to GitHub and npm | Checkout, package install, Pages OIDC, publish |

Node 24 (which ships bundled npm >= 11.5.1 required for OIDC trusted publishing) and Bun 1.4.2 are provisioned by the workflows (`actions/setup-node` and `oven-sh/setup-bun`). No separate global `npm@11.6.1` reinstall is needed. They do not need to be preinstalled, but the runner user must be able to write the Actions tool cache.

`actions/setup-node` uses `package-manager-cache: false` in every job, and `oven-sh/setup-bun` uses `no-cache: true` in `publish_npm.yml`. Local download caches already persist on the minis; uploading shared caches to GitHub caused required checks to stall in post-job cleanup after validation passed. Keep the local cache and `bun install --frozen-lockfile`, and avoid archiving machine-wide caches as part of each job. [setup-node documents the explicit opt-out](https://github.com/actions/setup-node#caching-global-packages-data).

Keep the runner online under a regular user. Do not run jobs as root.

The repository, GitHub Pages environment, and runner group must allow these self-hosted machines. OIDC must stay enabled so the Pages deploy job can mint ID tokens.

## Playwright and browser suites

Playwright browser tests (`test:browser`, `docs:smoke`), the `.github/actions/playwright-browsers` composite action, the Ubuntu Playwright/registry check in `publish_npm.yml`, the post-deploy `smoke` job in `docs.yml`, and `.github/workflows/registry_smoke.yml` are not run on CI, docs, or npm release hot paths.

Browser suites remain available for manual local verification (`bun run test:browser`, `bun run docs:smoke`) on macOS 14+ using the on-disk `~/Library/Caches/ms-playwright` cache (do not wrap that directory in `actions/cache`). If running WebKit locally, enable System Settings → Keyboard → Keyboard navigation (or `defaults write NSGlobalDomain AppleKeyboardUIMode -int 2`) and ensure Core Audio has a reachable output for debug-audio checks.

## npm trusted publishing

Only the `publish` job in `.github/workflows/publish_npm.yml` runs on GitHub-hosted `ubuntu-24.04`, a narrow exception to the Mac-mini-only runner policy because [npm trusted publishing requires GitHub-hosted runners](https://docs.npmjs.com/trusted-publishers/). Validation and the org security scan run in parallel on the Mac minis before the `npm-release` approval gate. `validate` builds the package once, runs lint, `tsrs --noEmit`, unit tests, bundle-size, and offline `pack:check` checks in parallel, packs once with `--ignore-scripts`, and uploads the tarball and `SHA256SUMS` (no docs build or Playwright suite).

`publish` performs a sparse shallow checkout (`.github/scripts/sha256.sh`, `.github/scripts/check-publish-auth.mjs`, `packages/haptic/package.json`), uses Node 24's bundled npm (no global `npm@11.6.1`, no Bun/workspace install, and no Playwright/`registry:check`), `contents: read` and `id-token: write`, and `--provenance --ignore-scripts` through OIDC trusted publishing. It downloads and SHA-256-verifies the exact `npm-package` tarball produced by `validate`; it does not repack it.

Create the GitHub `npm-release` environment and configure required reviewers in repository settings. The workflow references that environment, but YAML alone does not enable approval protection. Keep the Trusted Publisher for `@bloxwap/haptic` bound to organization **bloxwap**, repository **haptic**, workflow filename **publish_npm.yml**, environment **npm-release**, with direct publishing allowed. Keep the workflow filename unchanged. `@bloxwap/haptic@0.5.0` already published this way with SLSA provenance, and the transitional `NPM_TOKEN` fallback has been removed. The auth check accepts OIDC without a token; token-only commands such as `npm whoami`, collaborator checks, `npm deprecate`, and `npm access` still require separate token authentication.

## GitHub Pages

Documentation deploy keeps `pages: write` and `id-token: write` on the `deploy` job (gated on parallel `build` and `security` jobs) and uses `actions/configure-pages` / `actions/deploy-pages`, with no post-deploy `smoke` job. The `build` job inlines `dorny/paths-filter` on same-repo PRs and compiles and verifies the static export (`bun run build` once followed by `bun run docs:build`, which runs `check-export.mjs`). On non-PR runs (push to `main` or `workflow_dispatch`), `build` explicitly runs `sh .github/scripts/macos-path.sh` before checking `command -v gtar` and calling `actions/upload-pages-artifact`, because PRs never deploy and macOS LaunchDaemon `PATH` omits Homebrew. GitHub Pages uses OIDC on the self-hosted runners. npm publication uses the GitHub-hosted exception above.

Tests (`verify` with inlined `dorny/paths-filter`) and Documentation keep a per-ref concurrency group. `cancel-in-progress` is true for pull requests only, so superseded PR jobs free the minis and a later push does not abort an in-flight Pages deploy.
