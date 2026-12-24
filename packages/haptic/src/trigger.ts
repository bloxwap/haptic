"use client";

import type { HapticInput, TriggerOptions, Vibration } from 'web-haptics';
import type { HapticCapability } from './feedback';
import { isIOSWebKitWithoutVibration } from './platform';
import { defaultPatterns } from './presets';
import { requestVibration } from './vibration';

export interface HapticTriggerResult {
  /** The browser accepted a feedback request; this does not certify tactile output. */
  delivered: boolean;
  mechanism: 'browser-vibration' | 'physical-tap' | 'none';
  reason?: string;
}

/** Why imperative feedback is unavailable right now, or undefined when it is available. */
function unavailableReason(): string | undefined {
  if (typeof document === 'undefined' || !document || typeof navigator === 'undefined' || !navigator) return 'browser-unavailable';
  try {
    if (document.hidden) return 'document-hidden';
    if (typeof navigator.vibrate === 'function') {
      return navigator.userActivation?.hasBeenActive === false ? 'user-activation-required' : undefined;
    }
    // Transient activation alone cannot make a script-generated switch click trusted.
    if (isIOSWebKitWithoutVibration()) return navigator.userActivation?.isActive ? 'trusted-physical-tap-required' : 'user-activation-required';
    return 'vibration-unavailable';
  } catch {
    return 'vibration-unavailable';
  }
}

/** Probe imperative availability now, without creating DOM or requesting feedback. */
export function canTriggerHaptic(): HapticCapability {
  const reason = unavailableReason();
  return reason === undefined
    ? { available: true, mechanism: 'browser-vibration', observed: false }
    : { available: false, mechanism: 'none', observed: false, reason };
}

/** Work budgets apply before expansion, independently of browser-specific truncation. */
const MAX_EVENTS = 64;
const MAX_ENTRIES = 1024;
const MAX_TOTAL_MS = 10000;
export interface FeedbackPulse { duration: number; delay: number; intensity: number }
export interface PreparedFeedback { events: FeedbackPulse[]; pattern: number[]; hasPulse: boolean }

const presetCache: Partial<Record<string, PreparedFeedback>> = /* @__PURE__ */ Object.create(null);

function pushSegment(pattern: number[], duration: number, on: boolean): boolean {
  if (duration <= 0) return true;
  const last = pattern.length - 1;
  if (last >= 0 && (last % 2 === 0) === on) pattern[last] += duration;
  else {
    if (last < 0 && !on) pattern.push(0);
    pattern.push(duration);
  }
  return pattern.length <= MAX_ENTRIES;
}

function invalidNumber(value: unknown, min = 0): boolean {
  return typeof value !== 'number' || !Number.isFinite(value) || value < min;
}

/** Validate, bound and encode both imperative and component feedback identically. */
export function prepareFeedback(input: HapticInput, options?: TriggerOptions): PreparedFeedback | null {
  const intensity = options?.intensity ?? 0.5;
  if (invalidNumber(intensity, -Infinity)) return null;
  let values: readonly Vibration[];
  let total = 0;
  const preset = typeof input === 'string';
  if (typeof input === 'number') values = [{ duration: input }];
  else if (preset) {
    if (!Object.prototype.hasOwnProperty.call(defaultPatterns, input)) return null;
    if (presetCache[input]) return presetCache[input]!;
    values = defaultPatterns[input as keyof typeof defaultPatterns].pattern;
  } else {
    const raw = Array.isArray(input) ? input : input?.pattern;
    if (!Array.isArray(raw) || raw.length > MAX_EVENTS * 2) return null;
    if (raw.length > 0 && typeof raw[0] === 'number') {
      const converted: Vibration[] = [];
      for (let index = 0; index < raw.length; index++) {
        const value = raw[index];
        if (invalidNumber(value)) return null;
        if (index % 2 === 0) converted.push({ duration: value as number, delay: index === 0 ? 0 : (raw[index - 1] as number) });
      }
      if (raw.length % 2 === 0) total = Math.floor(raw[raw.length - 1] as number);
      values = converted;
    } else values = raw as Vibration[];
  }
  if (values.length > MAX_EVENTS) return null;
  const events: FeedbackPulse[] = [];
  const pattern: number[] = [];
  for (const event of values) {
    if (!event || invalidNumber(event.duration) ||
      (event.delay !== undefined && invalidNumber(event.delay)) ||
      (event.intensity !== undefined && invalidNumber(event.intensity, -Infinity))) return null;
    const duration = Math.min(Math.floor(event.duration), 1000);
    const delay = Math.floor(event.delay ?? 0);
    const strength = Math.max(0, Math.min(1, event.intensity ?? intensity));
    total += delay + duration;
    if (total > MAX_TOTAL_MS) return null;
    events.push({ duration, delay, intensity: strength });
    pushSegment(pattern, delay, false);
    if (strength <= 0 || strength >= 1) {
      if (!pushSegment(pattern, duration, strength >= 1)) return null;
    } else {
      for (let remaining = duration; remaining > 0; remaining -= 20) {
        const cycle = Math.min(20, remaining);
        const on = Math.max(1, Math.round(cycle * strength));
        if (!pushSegment(pattern, on, true)) return null;
        pushSegment(pattern, cycle - on, false);
      }
    }
  }
  const prepared: PreparedFeedback = { events, pattern, hasPulse: pattern.length > 2 || pattern[0] > 0 };
  if (preset) presetCache[input] = prepared;
  return prepared;
}

export function vibrationPattern(input: HapticInput, options?: TriggerOptions): number[] | null {
  return prepareFeedback(input, options)?.pattern ?? null;
}

const fail = (reason: string): HapticTriggerResult => ({ delivered: false, mechanism: 'none', reason });

/** Request feedback synchronously before returning a promise. Feedback failures never throw. */
export async function triggerHaptic(cue: HapticInput = 'selection', options?: TriggerOptions): Promise<HapticTriggerResult> {
  try {
    const reason = unavailableReason();
    if (reason !== undefined) return fail(reason);
    const feedback = prepareFeedback(cue, options);
    if (!feedback) return fail('invalid-input');
    if (!feedback.hasPulse) return fail('empty-pattern');
    return requestVibration(feedback.pattern)
      ? { delivered: true, mechanism: 'browser-vibration' }
      : fail('vibration-rejected');
  } catch {
    return fail('vibration-error');
  }
}
