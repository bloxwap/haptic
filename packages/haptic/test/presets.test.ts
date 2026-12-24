import { expect, it } from 'vitest';
import {
  defaultPatterns as upstreamPatterns,
  type HapticInput as UpstreamHapticInput,
  type HapticPattern as UpstreamHapticPattern,
  type HapticPreset as UpstreamHapticPreset,
  type TriggerOptions as UpstreamTriggerOptions,
  type Vibration as UpstreamVibration,
  type WebHapticsOptions as UpstreamWebHapticsOptions,
} from 'web-haptics';
import type {
  HapticInput,
  HapticPattern,
  HapticPreset,
  TriggerOptions,
  Vibration,
  WebHapticsOptions,
} from '../src/types';
import { defaultPatterns } from '../src/presets';

type AssertEqual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const _typeParity: [
  AssertEqual<Vibration, UpstreamVibration>,
  AssertEqual<HapticPattern, UpstreamHapticPattern>,
  AssertEqual<HapticPreset, UpstreamHapticPreset>,
  AssertEqual<HapticInput, UpstreamHapticInput>,
  AssertEqual<TriggerOptions, UpstreamTriggerOptions>,
  AssertEqual<WebHapticsOptions, UpstreamWebHapticsOptions>,
] = [true, true, true, true, true, true];

it('keeps local presets and public types identical to web-haptics', () => {
  expect(_typeParity.every(Boolean)).toBe(true);
  expect(defaultPatterns).toEqual(upstreamPatterns);
});
