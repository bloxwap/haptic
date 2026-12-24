"use client";

import { hapticsEnabled } from './gate';
import { createHapticsApi, type HapticKind, type HapticsApi } from './kinds';
import { requestVibration } from './vibration';

// Precompiled vibration arrays for the seven HapticKind cues so importing `haptics`
// or `useHaptics` does not pull in `prepareFeedback` or the full preset table.
// navigator.vibrate copies its argument, so reusing each array is safe.
// test/web-haptics-api.test.ts checks exact parity against triggerHaptic().
const compiled: Record<HapticKind, number[]> = {
  selection: [2, 6],
  light: [6, 9],
  medium: [14, 6, 4, 1],
  heavy: [35],
  success: [10, 10, 5, 65, 40],
  warning: [16, 4, 16, 104, 12, 8, 12, 8],
  error: [18, 2, 18, 42, 18, 2, 18, 42, 18, 2, 18, 2],
};
// Sticky user activation never reverts within a page, so it is read until first seen.
let activated = false;

/**
 * The hot path checks only what can change the outcome. It skips
 * `document.hidden`: browsers already return false for a hidden page without
 * a console intervention, and `triggerHaptic` keeps the full probe for
 * callers that need a reason.
 */
function fire(kind: HapticKind): void {
  if (!hapticsEnabled() || typeof navigator === 'undefined' || !navigator) return;
  try {
    // iOS WebKit has no Vibration API; <Haptic> covers taps there.
    if (typeof navigator.vibrate !== 'function') return;
    if (!activated) {
      // Calling before any user gesture logs a Chrome intervention warning; skip instead.
      if (navigator.userActivation?.hasBeenActive === false) return;
      activated = true;
    }
    requestVibration(compiled[kind]);
  } catch { /* Feedback cannot break the host action. */ }
}

/**
 * Cross-platform imperative haptics. In browsers this calls the Vibration API
 * directly, with no DOM, engine instance or animation frames.
 */
export const haptics: HapticsApi = /* @__PURE__ */ createHapticsApi(fire);

/** Return the stable `haptics` object. Safe to call outside React; never re-renders. */
export function useHaptics(): HapticsApi {
  return haptics;
}
