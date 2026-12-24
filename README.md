<h1 align="center">Bloxwap Haptic</h1>

<p align="center"><strong>Haptic feedback for React and React Native, with physical taps on iOS web, patterns on vibration-capable browsers, and expo-haptics on iOS and Android. <a href="https://bloxwap.github.io/haptic/">Try the live demo</a>.</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/@bloxwap/haptic"><img alt="npm version" src="https://img.shields.io/npm/v/@bloxwap/haptic?style=flat-square&amp;color=blue"></a>
  <a href="https://www.npmjs.com/package/@bloxwap/haptic"><img alt="npm downloads" src="https://img.shields.io/npm/dm/@bloxwap/haptic?style=flat-square&amp;color=blue"></a>
  <a href="https://github.com/bloxwap/haptic/actions/workflows/tests.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/bloxwap/haptic/tests.yml?branch=main&amp;label=CI&amp;style=flat-square"></a>
  <a href="https://bundlephobia.com/package/@bloxwap/haptic"><img alt="Bundle size" src="https://img.shields.io/bundlephobia/minzip/@bloxwap/haptic?label=minzipped+size&amp;style=flat-square&amp;color=blue"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/npm/l/@bloxwap/haptic?style=flat-square&amp;color=blue"></a>
</p>

## Features

- **One component wrapping the original React target.** `Haptic` and `HapticTarget` are aliases for a single wrapper that preserves your element's handlers, ref, focus, keyboard behavior, forms, links, drawer integration, and accessibility.
- **Cross-platform imperative haptics.** `haptics` and `useHaptics` share a single import across web (`navigator.vibrate`) and React Native (`expo-haptics` via the `react-native` export condition or `@bloxwap/haptic/native`) with a realm-wide enable gate and per-cue native lanes.
- **Eleven vibration presets and custom patterns.** Choose from presets such as `selection`, `success`, and `error`, or pass custom durations, alternating patterns, and event objects with delay and intensity within bounded input limits.
- **Opt-in iOS physical-tap ticks.** With `iosPhysicalTap`, physical taps on eligible iOS buttons and links can trigger the native system tick, while vibration-capable browsers use the Vibration API with pattern and intensity support.
- **Platform-free HIG semantic feedback.** `@bloxwap/haptic/feedback` exports semantic feedback adapters for Bloxwap Human Interface Guidelines without importing React, DOM, Web Audio, Expo, or React Native.
- **Server-safe rendering.** Preserves its `"use client"` boundary on the root entry, works with SSR and hydration, and ships ESM and CommonJS builds with TypeScript declarations.
- **Independently written, zero-dependency wrapper.** Local encoding, vibration ownership, and preview lifecycle with `web-haptics` (`0.0.6`)-compatible types and presets.

## Installation

```sh
npm install @bloxwap/haptic
```

For React Native and Expo apps, install the optional `expo-haptics` peer (`>=14.0.0`):

```sh
npx expo install expo-haptics
```

`react` (`^18.0.0 || ^19.0.0`) is a required peer dependency. `react-dom` (`^18.0.0 || ^19.0.0`) is an optional peer dependency that is required on web with a version matching React and omitted in React Native apps. `expo-haptics` (`>=14.0.0`) and `react-native` (`*`) are optional peer dependencies for native apps. ESM, CommonJS, and TypeScript declarations are included.

## Release status

Current release: `@bloxwap/haptic` `0.6.1` on [npm](https://www.npmjs.com/package/@bloxwap/haptic) (see the [changelog](packages/haptic/CHANGELOG.md)). The library is pre-1.0 (`0.x`), so minor releases may include breaking changes.

Physical-device (iPhone, Android, and iPadOS) and VoiceOver certification remains pending in [issue #9](https://github.com/bloxwap/haptic/issues/9). Automated checks establish browser interactions and API calls, not tactile output.

## Usage

By default, `Haptic` preserves the original pointer and click events. On iOS WebKit without vibration it stays silent. Set `iosPhysicalTap` to opt into the native switch overlay on a button or link that has no nested controls. That overlay intercepts pointer handlers, forwards an untrusted click without the original modifiers, coordinates, or click count, and exposes auxiliary clicks to ancestor capture handlers. Keep it off for gesture controls, modified links, or capture-based actions. Unsupported hosts keep their original interaction without an overlay.

Wrap a single React element to add haptic feedback:

```tsx
import { Haptic } from '@bloxwap/haptic';

export function SaveButton() {
  return (
    <Haptic feedback="success">
      <button onClick={() => console.log('Saved')}>Save</button>
    </Haptic>
  );
}
```

The original element keeps its handlers, ref, focus, and accessibility. The wrapper defaults to `inline-grid`; `className` and `style` control its layout.

```tsx
<Haptic
  feedback={[30, 60, 30]}
  triggerOptions={{ intensity: 0.7 }}
  webHapticsOptions={{ debug: false, showSwitch: false }}
  style={{ display: 'grid', width: '100%' }}
>
  <button>Continue</button>
</Haptic>
```

`enabled={false}`, `disabled={true}`, `policyEnabled={false}`, or `preferences={{ haptics: false }}` suppresses feedback while leaving the action available. Disabled, `aria-disabled="true"`, and `inert` hosts are detected automatically.

### Cross-platform `haptics`

One import works across web and native. React Native bundlers resolve `@bloxwap/haptic` to the native entry through the `react-native` export condition, while browsers resolve the web entry. `@bloxwap/haptic/native` is the explicit native entry.

```ts
import { haptics, setHapticsEnabled } from '@bloxwap/haptic';

haptics.selection(); // also light, medium, heavy, success, warning, error
setHapticsEnabled(storedPreference); // gate shared across entries and module formats in the same JavaScript realm; persistence is yours
```

`useHaptics()` returns the same stable object and never re-renders. `hapticsEnabled()` and `subscribeHapticsEnabled(listener)` read and observe the realm-wide gate.

- **Web.** Calls `navigator.vibrate` directly with precompiled preset patterns with no DOM, engine instance, or animation frames. It stays silent on iOS WebKit (opt into `<Haptic iosPhysicalTap>` there) and before the first user gesture.
- **iOS app.** Calls `expo-haptics` `selectionAsync`, `impactAsync`, and `notificationAsync`.
- **Android app.** Calls `performAndroidHapticsAsync` with `HapticFeedbackConstants` (`Segment_Tick`, `Virtual_Key`, `Context_Click`, `Long_Press`, `Confirm`, and `Reject`), falling back to the iOS-style calls on `expo-haptics` older than 14.

On native, each cue owns a lane with at most one tracked native call in flight. Calls that do not settle within one second expire without replay; this releases tracking and cannot retract work already sent to the OS. Taps that arrive while a lane is busy collapse into one trailing replay, so bursts never queue bridge calls. `installHapticBackend(backend | null)` swaps the physical backend for tests or a custom engine and returns an idempotent restore function; scopes may be restored out of order, retired backends are never reinstated, and changing the active backend drops pending replays. `createExpoHapticBackend(module, os?)` builds the default Expo backend.

### HIG semantic feedback

`@bloxwap/haptic/feedback` exports platform-free `FeedbackIntent`, `FeedbackEvent`, `FeedbackPreferences`, `HapticCapability`, `SemanticHaptic`, `HapticBackend`, `semanticHaptics`, `createHapticAdapter(backend)`, and `createNativeHapticAdapter(hostExpoModule, capability)`. The adapters implement Bloxwap HIG's haptic channel without importing React, DOM, Web Audio, Expo, or React Native. HIG owns preference storage, event deduplication, and cadence; the host supplies backend availability and AppState. API success is never hardware observation.

`HapticTarget` also accepts host `preferences={{ haptics }}` and `policyEnabled`. Application veto and stored preferences gate component intent; sound and motion remain independent. For HIG's physical iOS target, opt in with `iosPhysicalTap`, pre-approve eligibility, enable only the physical path, and disable debug audio. An iOS tick cannot be canceled after the OS activates its switch, and native Expo operations cannot retract an already submitted tick.

See the [HIG integration guide](https://bloxwap.github.io/haptic/docs/hig/) for mappings, backend injection, no-op defaults, independent channels, and validation limits.

## API

| Entry point | Environment | Purpose |
| --- | --- | --- |
| `@bloxwap/haptic` | Web (`import` / `require`) and React Native (`react-native`) | React wrapper (`Haptic` / `HapticTarget`), imperative web helpers, and cross-platform `haptics` API. |
| `@bloxwap/haptic/native` | React Native / Expo | Explicit native `haptics`, `useHaptics`, enable gate, `installHapticBackend`, and `createExpoHapticBackend`. |
| `@bloxwap/haptic/feedback` | Platform-free | HIG semantic feedback mappings and adapter factories with no UI or runtime platform imports. |

```ts
import {
  Haptic,
  HapticTarget,
  isIOSWebKitWithoutVibration,
  useIOSNativeHaptics,
  canTriggerHaptic,
  triggerHaptic,
  haptics,
  useHaptics,
  hapticsEnabled,
  setHapticsEnabled,
  subscribeHapticsEnabled,
  type HapticTargetProps,
  type HapticKind,
  type HapticsApi,
  type HapticInput,
  type HapticPattern,
  type HapticPreset,
  type TriggerOptions,
  type Vibration,
  type WebHapticsOptions,
  type HapticCapability,
  type HapticTriggerResult,
} from '@bloxwap/haptic';
```

| Export | Description |
| --- | --- |
| `Haptic` / `HapticTarget` | Component wrapping a single React element with haptic feedback. Props (`HapticTargetProps`): `children` (single element), `iosPhysicalTap` (default `false`), `enabled` (default `true`), `preferences` (`Pick<FeedbackPreferences, 'haptics'>`), `policyEnabled` (default `true`), `disabled` (default `false`), `feedback` (default `'selection'`), `triggerOptions`, `webHapticsOptions`, `className`, and `style`. |
| `isIOSWebKitWithoutVibration()` | Returns `true` when running on iOS WebKit without Vibration API support, indicating the opted-in native switch path applies. |
| `useIOSNativeHaptics()` | React hook returning the detected iOS routing value on the first client-only render; returns `false` during SSR and the first hydration render, then resolves client routing after hydration. |
| `canTriggerHaptic()` | Probes current imperative availability without creating DOM or requesting feedback. |
| `triggerHaptic(cue?, options?)` | Requests browser vibration with the same patterns as `HapticTarget` and resolves `{ delivered, mechanism, reason? }` without rejecting or creating auxiliary DOM. |
| `haptics` / `useHaptics()` | Cross-platform imperative API (`selection`, `light`, `medium`, `heavy`, `success`, `warning`, and `error`). `useHaptics()` returns the same stable `HapticsApi` object and never re-renders. |
| `hapticsEnabled()` / `setHapticsEnabled(on)` / `subscribeHapticsEnabled(listener)` | Read, update, and observe the realm-wide enable gate shared across entry points and module formats. |
| `installHapticBackend(backend \| null)` / `createExpoHapticBackend(module, os?)` | Exported from `@bloxwap/haptic/native` (along with types `NativeHapticBackend` and `ExpoHapticsModule`) for custom/test backends and default Expo backend construction. |
| `semanticHaptics` / `createHapticAdapter(backend)` / `createNativeHapticAdapter(hostExpoModule, capability)` | Exported from `@bloxwap/haptic/feedback` (along with `FeedbackIntent`, `FeedbackEvent`, `FeedbackPreferences`, `HapticCapability`, `SemanticHaptic`, and `HapticBackend`) for HIG integration. |

**Presets:** `selection`, `light`, `medium`, `heavy`, `soft`, `rigid`, `success`, `warning`, `error`, `nudge`, and `buzz`.

`feedback` accepts a preset string, duration in milliseconds, alternating on/off `number[]`, vibration event objects, or `{ pattern: [...] }`. The default is `selection`.

`delivered` means the browser accepted the request, not that tactile output was observed. iOS imperative requests report unavailable even inside a click handler or during transient activation because programmatic switch clicks cannot establish a trusted physical tap. Use `<HapticTarget iosPhysicalTap>` for the eligible iOS physical path after reviewing the overlay limitations above. See the [API guide](https://bloxwap.github.io/haptic/docs/api/).

## Platforms

iOS web feedback requires `iosPhysicalTap` and a physical tap and always uses the native system tick; presets and intensity do not change it. Timers, synthetic clicks, and asynchronous callbacks cannot promise physical feedback. Presets and intensity apply to vibration-capable browsers.

Desktop audio preview is opt-in with `webHapticsOptions={{ debug: true }}`. Hardware, browser, and user settings determine actual feedback; iPadOS routing alone does not prove haptic hardware. Browser automation does not establish tactile output.

For Next.js, place interactive usage in a client component. The build preserves its `"use client"` boundary on the root entry and renders safely through React SSR, with `useIOSNativeHaptics()` returning `false` during SSR and the first hydration render before resolving client routing.

### Pattern and lifecycle limits

Input is bounded to 64 events (128 alternating numeric entries), 1,024 encoded segments, and 10 seconds total including delays. Each event's vibration is capped at 1,000 ms, and fractional milliseconds are rounded down. Invalid or oversized input is silent. Browsers may impose tighter limits. Explicit event intensities, including those in named presets, take precedence over `triggerOptions.intensity`.

Component cleanup cancels only the vibration it most recently requested, provided another package API has not taken ownership. Direct calls to `navigator.vibrate` outside this package cannot participate in that ownership tracking. Canceling or disposing a preview invalidates pending audio initialization. Adapter disposal starts cancellation without waiting for it to settle before releasing the backend, and disposed adapters ignore all later operations.

## Documentation

- [Documentation site](https://bloxwap.github.io/haptic/docs/) — guides, API reference, platform notes, and HIG integration.
- [Interactive demo](https://bloxwap.github.io/haptic/) — live browser playground and preset tester.
- [API guide](https://bloxwap.github.io/haptic/docs/api/) — full component, hook, imperative, and native backend reference.
- [HIG integration guide](https://bloxwap.github.io/haptic/docs/hig/) — semantic feedback adapters and channel independence.
- [Package README](packages/haptic/README.md) — published npm documentation for `@bloxwap/haptic`.

The [evaluation](.github/planning/EVALUATION.md), [compatibility contract](.github/planning/COMPATIBILITY.md), and [task index](.github/planning/TASKS.md) record the independent build and release requirements.

## Development

This repository is a Bun workspace requiring Node.js 24 or newer (Bun owns `bun.lock`).

| Directory | Description |
| --- | --- |
| [`packages/haptic`](packages/haptic) | Published `@bloxwap/haptic` library, tests, and benchmarks. |
| [`apps/docs`](apps/docs) | Next.js and Fumadocs documentation site and live demo. |

```sh
bun install --frozen-lockfile
bun run build            # build the library (required before size, pack:check, and docs commands on a clean checkout)
bun run lint             # HIG, workspace dependency, and git diff checks
bun run typecheck        # TypeScript validation with tsrs
bun run test             # run the unit test suite
bun run coverage         # tests with 100% line/branch/function coverage enforcement
bun run size             # bundle size check
bun run pack:check       # verify packed tarball allowlist, directives, and offline ESM/CJS/SSR imports
bun run check            # build and run lint, typecheck, test, size, and pack:check in parallel
bun run test:browser     # Playwright browser tests
bun run bench            # simulated-browser dispatch benchmarks
bun run dev              # docs dev server at http://localhost:3905
```

Type checking uses [`tsrs`](https://github.com/oxc-project/tsrs), a Rust port of the TypeScript 7 compiler that reports the same diagnostics as `tsc`. `tsrs` ships binaries for macOS on Apple Silicon and Linux (x64/arm64) only. On Windows or an Intel Mac, run `tsc` directly instead:

```sh
./node_modules/.bin/tsc -p packages/haptic/tsconfig.json --noEmit
bun run --cwd apps/docs fumadocs-mdx && bun run --cwd apps/docs next typegen
./node_modules/.bin/tsc -p apps/docs/tsconfig.json --noEmit
(cd apps/docs && node scripts/check-snippets.mjs --tsc)
```

The library build (`tsup`) does not depend on `tsrs`, so `bun run build`, tests, and coverage work everywhere. `bun run docs:build` runs `tsrs` before `next build`; on Windows or an Intel Mac, run the `fumadocs-mdx`, `next typegen`, `tsc`, and `check-snippets.mjs --tsc` commands above, then `NEXT_PUBLIC_BASE_PATH=/haptic bun run --cwd apps/docs next build && (cd apps/docs && NEXT_PUBLIC_BASE_PATH=/haptic node scripts/check-export.mjs)`.

Documentation build, verification, and preview (run `bun run build` first on a clean checkout; served locally at `http://localhost:3905` with `bun run dev`):

```sh
bun run build
NEXT_PUBLIC_BASE_PATH=/haptic bun run docs:build
bun run docs:check
bun run docs:smoke
bun run docs:preview
```

### Documentation dev-server ports

| Repository | Port |
| --- | --- |
| hyperliquid | 3901 |
| chart | 3902 |
| sfx | 3903 |
| font | 3904 |
| haptic | 3905 |

## License

[MIT](LICENSE)

`web-haptics` (`0.0.6`) is independently distributed under MIT; website fonts retain their [OFL license notice](apps/docs/public/licenses/bloxwap-font-OFL.txt), which is included in the static site.
