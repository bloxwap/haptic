import { disabledRevision, hapticsEnabled } from './gate';
import type { HapticKind } from './kinds';

/** Structurally identical to @bloxwap/hig/feedback/native `NativeHapticBackend`. */
export interface NativeHapticBackend {
  selection: () => Promise<unknown>;
  impact: (style: 'light' | 'medium' | 'heavy') => Promise<unknown>;
  notification: (type: 'success' | 'warning' | 'error') => Promise<unknown>;
}

type Calls = { [Kind in HapticKind]: () => unknown };
interface Installation { calls: Calls | null; resolved: boolean; retired: boolean; previous?: Installation }
interface Lane { trailing: boolean; token: number; revision: number; deadline: number }
/** Stop tracking hung native calls after one second; never replay their stale taps. */
const TIMEOUT = 1000;
function compile(backend: NativeHapticBackend): Calls {
  return {
    selection: () => backend.selection(),
    light: () => backend.impact('light'), medium: () => backend.impact('medium'), heavy: () => backend.impact('heavy'),
    success: () => backend.notification('success'), warning: () => backend.notification('warning'), error: () => backend.notification('error'),
  };
}

/** One tracked call and at most one trailing replay per cue, within the current installation. */
export function createHapticLanes(resolveDefault: () => NativeHapticBackend | null) {
  const root: Installation = { calls: null, resolved: false, retired: false };
  let current = root;
  const lanes: Partial<Record<HapticKind, Lane>> = {};
  let nextToken = 0;
  let queued = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop(): void {
    if (timer) { clearTimeout(timer); timer = undefined; }
  }
  function sweep(): void {
    queued = false;
    let now = 0, next = Infinity;
    for (const kind in lanes) {
      const lane = lanes[kind as HapticKind]!;
      if (!lane.token) continue;
      now ||= Date.now();
      const deadline = lane.deadline || (lane.deadline = now + TIMEOUT);
      if (now >= deadline) { lane.token = 0; lane.trailing = false; }
      else if (deadline < next) next = deadline;
    }
    if (next === Infinity) stop();
    else if (!timer) timer = setTimeout(() => { timer = undefined; sweep(); }, next - now);
  }
  function reset(): void {
    stop();
    for (const kind in lanes) { const lane = lanes[kind as HapticKind]!; lane.token = 0; lane.trailing = false; }
  }
  function settle(kind: HapticKind, lane: Lane, token: number, expired: boolean): void {
    if (lane.token !== token) return;
    lane.token = 0;
    const replay = lane.trailing && !expired && lane.revision === disabledRevision();
    lane.trailing = false;
    if (replay) fire(kind);
    else if (timer) sweep();
  }
  function fire(kind: HapticKind): void {
    if (!hapticsEnabled()) return;
    let lane = lanes[kind];
    if (lane?.token) { lane.trailing = true; return; }
    try {
      if (!current.resolved) {
        const backend = resolveDefault();
        current.calls = backend ? compile(backend) : null;
        current.resolved = true;
      }
      // Check silence before queuing anything.
      if (!current.calls) return;
      lane ??= (lanes[kind] = { trailing: false, token: 0, revision: 0, deadline: 0 });
      const token = lane.token = ++nextToken;
      lane.revision = disabledRevision();
      lane.deadline = 0;
      try {
        const pending = current.calls[kind]();
        const then = (pending as PromiseLike<unknown> | null | undefined)?.then;
        if (typeof then === 'function') {
          const done = () => settle(kind, lane!, token, false);
          then.call(pending, done, done);
          if (lane.token === token && !queued) { queued = true; queueMicrotask(sweep); }
        } else settle(kind, lane, token, false);
      } catch { settle(kind, lane, token, true); }
    } catch { /* A failed default resolver remains unresolved and can recover on the next cue. */ }
  }
  return {
    fire,
    /** Restore removes this scope, even when scopes are released out of order. */
    install(backend: NativeHapticBackend | null): () => void {
      const installation: Installation = { calls: backend ? compile(backend) : null, resolved: true, retired: false, previous: current };
      current = installation;
      reset();
      return () => {
        if (installation.retired) return;
        installation.retired = true;
        if (current !== installation) return;
        do { current = current.previous!; } while (current.retired);
        reset();
      };
    },
  };
}
