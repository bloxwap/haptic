import { disabledRevision, hapticsEnabled } from './gate';
import type { HapticKind } from './kinds';

/** Structurally identical to @bloxwap/hig/feedback/native `NativeHapticBackend`. */
export interface NativeHapticBackend {
  selection: () => Promise<unknown>;
  impact: (style: 'light' | 'medium' | 'heavy') => Promise<unknown>;
  notification: (type: 'success' | 'warning' | 'error') => Promise<unknown>;
}

interface Installation { backend: NativeHapticBackend | null; resolved: boolean; retired: boolean; previous?: Installation }
interface Lane { trailing: boolean; token: number; revision: number; deadline?: number }
/** Stop tracking hung native calls after one second; never replay their stale taps. */
const TIMEOUT = 1000;

/** One tracked call and at most one trailing replay per cue, within the current installation. */
export function createHapticLanes(resolveDefault: () => NativeHapticBackend | null) {
  const root: Installation = { backend: null, resolved: false, retired: false };
  let current = root;
  const lanes: Partial<Record<HapticKind, Lane>> = Object.create(null);
  let nextToken = 0;
  let active = 0;
  let queued = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onTimeout = () => { timer = undefined; sweep(); };
  function stop(): void {
    if (timer) { clearTimeout(timer); timer = undefined; }
  }
  function sweep(): void {
    queued = false;
    if (!active) return;
    const perf = globalThis.performance;
    const now = typeof perf?.now === 'function' ? perf.now() : Date.now();
    let next = Infinity;
    for (const kind in lanes) {
      const lane = lanes[kind as HapticKind]!;
      if (!lane.token) continue;
      let deadline = lane.deadline;
      if (deadline === undefined || deadline - now > TIMEOUT) deadline = lane.deadline = now + TIMEOUT;
      if (now >= deadline) { lane.token = 0; lane.trailing = false; active--; }
      else if (deadline < next) next = deadline;
    }
    if (next === Infinity) stop();
    else if (!timer) timer = setTimeout(onTimeout, next - now);
  }
  function reset(): void {
    stop();
    active = 0;
    for (const kind in lanes) { const lane = lanes[kind as HapticKind]!; lane.token = 0; lane.trailing = false; }
  }
  function settle(kind: HapticKind, lane: Lane, token: number): void {
    if (lane.token !== token) return;
    lane.token = 0;
    active--;
    const replay = lane.trailing && lane.revision === disabledRevision();
    lane.trailing = false;
    if (replay) fire(kind);
    else if (!active) stop();
  }
  function fire(kind: HapticKind): void {
    if (!hapticsEnabled()) return;
    let lane = lanes[kind];
    if (lane?.token) { lane.trailing = true; return; }
    try {
      if (!current.resolved) {
        current.backend = resolveDefault();
        current.resolved = true;
      }
      // Check silence before queuing anything.
      const backend = current.backend;
      if (!backend) return;
      lane ??= (lanes[kind] = { trailing: false, token: 0, revision: 0 });
      const token = lane.token = ++nextToken;
      active++;
      lane.revision = disabledRevision();
      lane.deadline = undefined;
      try {
        const pending = kind === 'selection'
          ? backend.selection()
          : kind === 'light' || kind === 'medium' || kind === 'heavy'
            ? backend.impact(kind)
            : backend.notification(kind);
        const then = (pending as PromiseLike<unknown> | null | undefined)?.then;
        if (typeof then === 'function') {
          const done = () => settle(kind, lane!, token);
          then.call(pending, done, done);
          if (lane.token === token && !queued) { queued = true; queueMicrotask(sweep); }
        } else settle(kind, lane, token);
      } catch { if (lane.token === token) { lane.trailing = false; settle(kind, lane, token); } }
    } catch { /* A failed default resolver remains unresolved and can recover on the next cue. */ }
  }
  return {
    fire,
    /** Restore removes this scope, even when scopes are released out of order. */
    install(backend: NativeHapticBackend | null): () => void {
      const installation: Installation = { backend, resolved: true, retired: false, previous: current };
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
