/** Structural compatibility with @bloxwap/hig 0.2.0; this entry has no platform imports. */
export type FeedbackIntent = 'press' | 'activate' | 'release' | 'cancel' | 'selection' | 'toggle' | 'disclosure' | 'success' | 'warning' | 'error' | 'notification';
export interface FeedbackEvent {
  id: string; source: string; intent: FeedbackIntent;
  origin: 'pointer' | 'keyboard' | 'native' | 'programmatic';
  impact?: 'light' | 'medium' | 'heavy';
  cancelled?: boolean; disabled?: boolean; busy?: boolean; suppressed?: boolean;
}
export interface FeedbackPreferences { version: 1; sound: boolean; haptics: boolean; volume: number; motion: boolean }
export interface HapticCapability {
  available: boolean; mechanism: 'none' | 'browser-vibration' | 'physical-tap' | 'native-haptics';
  observed: boolean; reason?: string;
}
/** HIG's intentionally silent phases stay silent on every backend. */
export const semanticHaptics = {
  press: null, activate: 'selection', release: null, cancel: null,
  selection: 'selection', toggle: 'selection', disclosure: null,
  success: 'success', warning: 'warning', error: 'error', notification: null,
} as const;
export type SemanticHaptic = Exclude<typeof semanticHaptics[FeedbackIntent], null> | 'light' | 'medium' | 'heavy';
export interface HapticBackend {
  capability: HapticCapability;
  trigger: (cue: SemanticHaptic) => void | Promise<void>;
  cancel: () => void | Promise<void>;
  dispose: () => void | Promise<void>;
}
const RESOLVED = /* @__PURE__ */ Promise.resolve();
const noop = () => {};
function attempt(action: () => void | Promise<void>): Promise<void> {
  try {
    const result = action();
    return result && typeof result.then === 'function' ? Promise.resolve(result).then(noop, noop) : RESOLVED;
  } catch { return RESOLVED; }
}
/** Inject browser/native operations. HIG owns deduplication, cadence and storage. */
export function createHapticAdapter(backend: HapticBackend) {
  let disposed = false;
  let background = false;
  return {
    capability: backend.capability,
    play(event: FeedbackEvent, preferences: FeedbackPreferences): Promise<void> {
      if (disposed || !event) return RESOLVED;
      return attempt(() => {
        if (event.intent === 'cancel') return backend.cancel();
        if (background || !backend.capability.available || !preferences?.haptics || event.cancelled || event.disabled || event.busy || event.suppressed) return;
        const cue = Object.prototype.hasOwnProperty.call(semanticHaptics, event.intent)
          ? semanticHaptics[event.intent]
          : null;
        if (!cue) return;
        const impact = event.impact;
        if (impact !== undefined && impact !== 'light' && impact !== 'medium' && impact !== 'heavy') return;
        return backend.trigger(impact ?? cue);
      });
    },
    cancel(): Promise<void> {
      return disposed ? RESOLVED : attempt(() => backend.cancel());
    },
    setBackground(value: boolean): Promise<void> {
      if (disposed) return RESOLVED;
      background = value;
      return value ? attempt(() => backend.cancel()) : RESOLVED;
    },
    dispose(): Promise<void> {
      if (disposed) return RESOLVED;
      disposed = true;
      // Start cancellation first, but disposal must not depend on it settling.
      void attempt(() => backend.cancel());
      return attempt(() => backend.dispose());
    },
  };
}

/** Pass the Expo Haptics module from the native host; no Expo dependency here. */
export function createNativeHapticAdapter<Impact, Notification>(haptics: {
  ImpactFeedbackStyle: { Light: Impact; Medium: Impact; Heavy: Impact };
  NotificationFeedbackType: { Success: Notification; Warning: Notification; Error: Notification };
  selectionAsync: () => Promise<void>;
  impactAsync: (style: Impact) => Promise<void>;
  notificationAsync: (type: Notification) => Promise<void>;
}, capability: HapticCapability) {
  // A mapped type, not a switch: adding a SemanticHaptic member fails the type check until it is mapped here.
  const { Light, Medium, Heavy } = haptics.ImpactFeedbackStyle;
  const { Success, Warning, Error } = haptics.NotificationFeedbackType;
  const cues: { [Cue in SemanticHaptic]: () => Promise<void> } = Object.assign(Object.create(null), {
    selection: () => haptics.selectionAsync(),
    light: () => haptics.impactAsync(Light),
    medium: () => haptics.impactAsync(Medium),
    heavy: () => haptics.impactAsync(Heavy),
    success: () => haptics.notificationAsync(Success),
    warning: () => haptics.notificationAsync(Warning),
    error: () => haptics.notificationAsync(Error),
  });
  return createHapticAdapter({
    capability,
    trigger: cue => cues[cue](),
    // Expo exposes no cancellation/disposal handle for an already submitted tick.
    cancel() {}, dispose() {},
  });
}
