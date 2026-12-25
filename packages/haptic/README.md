<h1 align="center">Bloxwap Haptic</h1>

<p align="center"><strong>Haptic feedback for React and React Native, with physical taps on iOS web, patterns on vibration-capable browsers, and expo-haptics on iOS and Android. <a href="https://bloxwap.github.io/haptic/">Try the live demo</a>.</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/@bloxwap/haptic"><img alt="npm version" src="https://img.shields.io/npm/v/@bloxwap/haptic?style=flat-square&amp;color=blue"></a>
  <a href="https://www.npmjs.com/package/@bloxwap/haptic"><img alt="npm downloads" src="https://img.shields.io/npm/dm/@bloxwap/haptic?style=flat-square&amp;color=blue"></a>
  <a href="https://github.com/bloxwap/haptic/actions/workflows/tests.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/bloxwap/haptic/tests.yml?branch=main&amp;label=CI&amp;style=flat-square"></a>
  <a href="https://bundlephobia.com/package/@bloxwap/haptic"><img alt="Bundle size" src="https://img.shields.io/bundlephobia/minzip/@bloxwap/haptic?label=minzipped+size&amp;style=flat-square&amp;color=blue"></a>
  <a href="https://github.com/bloxwap/haptic/blob/main/LICENSE"><img alt="License" src="https://img.shields.io/npm/l/@bloxwap/haptic?style=flat-square&amp;color=blue"></a>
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

Current release: `@bloxwap/haptic` `0.6.1` (see the [changelog](https://github.com/bloxwap/haptic/blob/main/packages/haptic/CHANGELOG.md)). The library is pre-1.0 (`0.x`), so minor releases may include breaking changes.

Physical-device (iPhone, Android, and iPadOS) and VoiceOver certification remains pending in [issue #9](https://github.com/bloxwap/haptic/issues/9). Automated checks establish browser interactions and API calls, not tactile output.

## Usage

By default, `Haptic` preserves the original pointer and click events. On iOS WebKit without vibration it stays silent. Set `iosPhysicalTap` to opt into the native switch overlay on a button or link that has no nested controls. That overlay intercepts pointer handlers, forwards an untrusted click without the original modifiers, coordinates, or click count, and exposes auxiliary clicks to ancestor capture handlers. Keep it off for gesture controls, modified links, or capture-based actions. Unsupported hosts keep their original interaction without an overlay.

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

Your target keeps its handlers, ref, focus, and accessibility attributes. `HapticTarget` is an alias for `Haptic`. The wrapper uses `inline-grid` by default; `className` and `style` control its layout.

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

Options: `iosPhysicalTap` (default `false`), `enabled` (default `true`), `preferences` (`Pick<FeedbackPreferences, 'haptics'>`), `policyEnabled` (default `true`), `disabled` (default `false`), `feedback` (default `'selection'`), `triggerOptions`, `webHapticsOptions`, `className`, and `style`. Passing `enabled={false}`, `disabled={true}`, `policyEnabled={false}`, or `preferences={{ haptics: false }}` suppresses feedback while leaving the action available. Disabled, `aria-disabled="true"`, and `inert` hosts are detected automatically.

`feedback` accepts `selection`, `light`, `medium`, `heavy`, `soft`, `rigid`, `success`, `warning`, `error`, `nudge`, `buzz`, a duration in milliseconds, alternating on/off `number[]` arrays, vibration event objects, or a `{ pattern: [...] }` preset object.

Opted-in iOS physical taps use a native system tick; presets and intensity apply to vibration-capable browsers and do not change the iOS tick. Synthetic events, timers, and asynchronous callbacks cannot promise iOS feedback. Desktop audio preview is opt-in with `webHapticsOptions={{ debug: true }}`. Actual feedback depends on hardware, browser, and settings; iPadOS routing alone does not prove haptic hardware.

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

Native installs need the optional peer `expo-haptics` (`npx expo install expo-haptics`). Each cue owns a lane with at most one tracked native call in flight. Calls that do not settle within one second expire without replay; this releases tracking and cannot retract work already sent to the OS. Taps that arrive while a lane is busy collapse into one trailing replay, so bursts never queue bridge calls. `installHapticBackend(backend | null)` swaps the physical backend for tests or a custom engine and returns an idempotent restore function; scopes may be restored out of order, retired backends are never reinstated, and changing the active backend drops pending replays. `createExpoHapticBackend(module, os?)` builds the default Expo backend.

### HIG semantic feedback

`@bloxwap/haptic/feedback` exports platform-free `FeedbackIntent`, `FeedbackEvent`, `FeedbackPreferences`, `HapticCapability`, `SemanticHaptic`, `HapticBackend`, `semanticHaptics`, `createHapticAdapter(backend)`, and `createNativeHapticAdapter(hostExpoModule, capability)`. The adapters implement Bloxwap HIG's haptic channel without importing React, DOM, Web Audio, Expo, or React Native. HIG owns preference storage, event deduplication, and cadence; the host supplies backend availability and AppState. API success is never hardware observation.

`HapticTarget` also accepts host `preferences={{ haptics }}` and `policyEnabled`. Application veto and stored preferences gate component intent; sound and motion remain independent. For HIG's physical iOS target, opt in with `iosPhysicalTap`, pre-approve eligibility, enable only the physical path, and disable debug audio. An iOS tick cannot be canceled after the OS activates its switch, and native Expo operations cannot retract an already submitted tick.

See the [HIG integration guide](https://bloxwap.github.io/haptic/docs/hig/) for mappings, backend injection, no-op defaults, independent channels, and validation limits.

## API

| Entry point | Environment | Exports |
| --- | --- | --- |
| `@bloxwap/haptic` | Web (`import` / `require`) and React Native (`react-native`) | `Haptic`, `HapticTarget`, `isIOSWebKitWithoutVibration`, `useIOSNativeHaptics`, `canTriggerHaptic`, `triggerHaptic`, `haptics`, `useHaptics`, `hapticsEnabled`, `setHapticsEnabled`, `subscribeHapticsEnabled`, and types `HapticTargetProps`, `HapticKind`, `HapticsApi`, `HapticCapability`, `HapticTriggerResult`, `HapticInput`, `HapticPattern`, `HapticPreset`, `TriggerOptions`, `Vibration`, and `WebHapticsOptions`. |
| `@bloxwap/haptic/native` | React Native / Expo | `haptics`, `useHaptics`, `hapticsEnabled`, `setHapticsEnabled`, `subscribeHapticsEnabled`, `installHapticBackend`, `createExpoHapticBackend`, and types `HapticKind`, `HapticsApi`, `NativeHapticBackend`, and `ExpoHapticsModule`. |
| `@bloxwap/haptic/feedback` | Platform-free | `semanticHaptics`, `createHapticAdapter`, `createNativeHapticAdapter`, and types `FeedbackIntent`, `FeedbackEvent`, `FeedbackPreferences`, `HapticCapability`, `SemanticHaptic`, and `HapticBackend`. |

The wrapper and platform code are independently written with zero runtime dependencies; feedback types and preset definitions remain compatible with `web-haptics` (`0.0.6`). Encoding, vibration ownership, and preview lifecycle are implemented locally.

`useIOSNativeHaptics()` returns the detected routing value on the first client-only render. It returns `false` on the server and during the first hydration render, then resolves client routing after hydration. For Next.js, place interactive usage in a client component; the root entry preserves its `"use client"` directive and renders safely through React SSR.

`canTriggerHaptic()` probes current imperative availability without creating DOM or requesting feedback. `triggerHaptic(cue?, options?)` requests browser vibration with the same patterns and resolves `{ delivered, mechanism, reason? }` without rejecting or creating auxiliary DOM. `delivered` means browser acceptance, not observed tactile output. iOS imperative feedback reports unavailable even during transient activation because programmatic switch clicks do not establish a trusted physical tap. Use `<HapticTarget iosPhysicalTap>` for the eligible iOS physical path after reviewing the overlay limitations above.

## Pattern and lifecycle limits

Input is bounded to 64 events (128 alternating numeric entries), 1,024 encoded segments, and 10 seconds total including delays. Each event's vibration is capped at 1,000 ms, and fractional milliseconds are rounded down. Invalid or oversized input is silent. Browsers may impose tighter limits. Explicit event intensities, including those in named presets, take precedence over `triggerOptions.intensity`.

Component cleanup cancels only the vibration it most recently requested, provided another package API has not taken ownership. Direct calls to `navigator.vibrate` outside this package cannot participate in that ownership tracking. Canceling or disposing a preview invalidates pending audio initialization. Adapter disposal starts cancellation without waiting for it to settle before releasing the backend, and disposed adapters ignore all later operations.

## Documentation

- [Documentation site](https://bloxwap.github.io/haptic/docs/) — guides, API reference, platform notes, and HIG integration.
- [Interactive demo](https://bloxwap.github.io/haptic/) — live browser playground and preset tester.
- [API guide](https://bloxwap.github.io/haptic/docs/api/) — full component, hook, imperative, and native backend reference.
- [HIG integration guide](https://bloxwap.github.io/haptic/docs/hig/) — semantic feedback adapters and channel independence.
- [Source and release evidence](https://github.com/bloxwap/haptic) — GitHub repository, planning records, and tests.

## License

[MIT](https://github.com/bloxwap/haptic/blob/main/LICENSE)

`web-haptics` (`0.0.6`) is independently distributed under MIT.
