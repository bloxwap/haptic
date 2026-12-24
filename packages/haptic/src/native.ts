import * as ExpoHaptics from 'expo-haptics';
import { Platform } from 'react-native';
import { createHapticsApi, type HapticKind, type HapticsApi } from './kinds';
import { createHapticLanes, type NativeHapticBackend } from './lanes';

export { hapticsEnabled, setHapticsEnabled, subscribeHapticsEnabled } from './gate';
export type { HapticKind, HapticsApi } from './kinds';
export type { NativeHapticBackend } from './lanes';

/** The subset of `expo-haptics` this package calls. Pass the module itself. */
export interface ExpoHapticsModule {
  ImpactFeedbackStyle: { Light: unknown; Medium: unknown; Heavy: unknown };
  NotificationFeedbackType: { Success: unknown; Warning: unknown; Error: unknown };
  AndroidHaptics?: Record<'Segment_Tick' | 'Virtual_Key' | 'Context_Click' | 'Long_Press' | 'Confirm' | 'Reject', unknown>;
  selectionAsync: () => Promise<void>;
  impactAsync: (style: never) => Promise<void>;
  notificationAsync: (type: never) => Promise<void>;
  performAndroidHapticsAsync?: (type: never) => Promise<void>;
}

/**
 * Build the platform backend from the `expo-haptics` module. Enum values are
 * resolved once here so each tap is a direct native call with no lookups.
 * Android uses View.performHapticFeedback constants rather than Expo's
 * impact/notification calls, which Expo implements with Vibrator effects there.
 */
export function createExpoHapticBackend(haptics: ExpoHapticsModule, os: string = Platform.OS): NativeHapticBackend {
  const { AndroidHaptics: android, performAndroidHapticsAsync: perform } = haptics;
  if (os === 'android' && android && typeof perform === 'function') {
    const map: Record<HapticKind, unknown> = Object.assign(Object.create(null), {
      selection: android.Segment_Tick,
      light: android.Virtual_Key,
      medium: android.Context_Click,
      heavy: android.Long_Press,
      success: android.Confirm,
      warning: android.Reject,
      error: android.Reject,
    });
    const run = (kind: HapticKind) => perform.call(haptics, map[kind] as never);
    return { selection: () => run('selection'), impact: run, notification: run };
  }
  const { ImpactFeedbackStyle: I, NotificationFeedbackType: N } = haptics;
  const impact: Record<'light' | 'medium' | 'heavy', unknown> = Object.assign(Object.create(null), { light: I.Light, medium: I.Medium, heavy: I.Heavy });
  const notification: Record<'success' | 'warning' | 'error', unknown> = Object.assign(Object.create(null), { success: N.Success, warning: N.Warning, error: N.Error });
  return {
    selection: () => haptics.selectionAsync(),
    impact: style => haptics.impactAsync(impact[style] as never),
    notification: type => haptics.notificationAsync(notification[type] as never),
  };
}

function defaultBackend(): NativeHapticBackend | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  return createExpoHapticBackend(ExpoHaptics as unknown as ExpoHapticsModule, Platform.OS);
}

const lanes = /* @__PURE__ */ createHapticLanes(defaultBackend);

/**
 * Cross-platform imperative haptics. On iOS and Android this drives
 * `expo-haptics` through per-cue lanes that collapse bursts.
 */
export const haptics: HapticsApi = /* @__PURE__ */ (() => createHapticsApi(lanes.fire))();

/** Return the stable `haptics` object. Safe to call outside React; never re-renders. */
export function useHaptics(): HapticsApi {
  return haptics;
}

/**
 * Replace the physical backend, for tests or a custom engine. `null` silences
 * haptics. Returns a function that restores the previous backend.
 */
export function installHapticBackend(backend: NativeHapticBackend | null): () => void {
  return lanes.install(backend);
}
