import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createHapticLanes, type NativeHapticBackend } from '../src/lanes';
import { setHapticsEnabled } from '../src/gate';
const backend = (call: () => Promise<unknown>): NativeHapticBackend => ({ selection: call, impact: call, notification: call });
function deferred() { let resolve!: () => void; const promise = new Promise<void>(yes => { resolve = yes; }); return { promise, resolve }; }
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('restores lazy defaults after a temporary backend or silence before first use', () => {
  for (const temporary of [null, backend(vi.fn())]) {
    const call = vi.fn(); const resolve = vi.fn(() => backend(call));
    const lanes = createHapticLanes(resolve);
    const restore = lanes.install(temporary); restore(); restore(); lanes.fire('selection');
    expect(resolve).toHaveBeenCalledOnce(); expect(call).toHaveBeenCalledOnce();
  }
});
it('keeps distinct silence scopes and never resurrects an out-of-order retired backend', () => {
  const call = vi.fn(); const retired = vi.fn(); const lanes = createHapticLanes(() => backend(call));
  const first = lanes.install(null), second = lanes.install(null);
  first(); lanes.fire('selection'); expect(call).not.toHaveBeenCalled();
  second(); lanes.fire('selection'); expect(call).toHaveBeenCalledOnce();
  const a = lanes.install(backend(retired)), b = lanes.install(null);
  a(); b(); lanes.fire('selection'); expect(retired).not.toHaveBeenCalled(); expect(call).toHaveBeenCalledTimes(2);
});
it('releases a replaced lane immediately and ignores old settlements and queued taps', async () => {
  const old = deferred(), next = deferred();
  const oldCall = vi.fn(() => old.promise), nextCall = vi.fn(() => next.promise);
  const lanes = createHapticLanes(() => backend(oldCall));
  lanes.fire('selection'); lanes.fire('selection');
  const restore = lanes.install(backend(nextCall)); lanes.fire('selection');
  expect(nextCall).toHaveBeenCalledOnce(); old.resolve(); await flush(); expect(nextCall).toHaveBeenCalledOnce();
  restore(); next.resolve(); await flush(); expect(oldCall).toHaveBeenCalledOnce();
  lanes.fire('selection'); expect(oldCall).toHaveBeenCalledTimes(2);
});
it('silenced calls and old settlements cannot replay into a restored default', async () => {
  const old = deferred(); const call = vi.fn(() => old.promise); const lanes = createHapticLanes(() => backend(call));
  lanes.fire('selection'); lanes.fire('selection');
  const restore = lanes.install(null); lanes.fire('selection'); restore();
  old.resolve(); await flush(); expect(call).toHaveBeenCalledOnce();
  lanes.fire('selection'); expect(call).toHaveBeenCalledTimes(2);
});
it('expires a hung call after a second without replay and ignores a late settlement', async () => {
  const first = deferred(), second = deferred();
  const call = vi.fn().mockReturnValueOnce(first.promise).mockReturnValue(second.promise);
  const lanes = createHapticLanes(() => backend(call)); lanes.fire('selection'); lanes.fire('selection');
  await vi.advanceTimersByTimeAsync(1000); expect(call).toHaveBeenCalledOnce();
  lanes.fire('selection'); first.resolve(); await flush(); lanes.fire('selection');
  expect(call).toHaveBeenCalledTimes(2); second.resolve(); await flush(); expect(call).toHaveBeenCalledTimes(3);
});
it('contains resolver and thenable failures and recovers on the next cue', () => {
  const call = vi.fn(); const resolve = vi.fn().mockImplementationOnce(() => { throw Error('initializing'); }).mockReturnValue(backend(call));
  const lanes = createHapticLanes(resolve); expect(() => lanes.fire('selection')).not.toThrow(); lanes.fire('selection'); expect(call).toHaveBeenCalledOnce();
  for (const pending of [{ get then() { throw Error('accessor'); } }, { then() { throw Error('hookup'); } }]) {
    const bad = vi.fn(() => pending as unknown as Promise<void>); lanes.install(backend(bad));
    expect(() => { lanes.fire('selection'); lanes.fire('selection'); }).not.toThrow(); expect(bad).toHaveBeenCalledTimes(2);
  }
});
it('handles double settlements without freeing a newer flight', () => {
  let settle!: () => void; const pending = { then(yes: () => void) { settle = yes; } };
  const call = vi.fn(() => pending as unknown as Promise<void>); const lanes = createHapticLanes(() => backend(call));
  lanes.fire('selection'); const old = settle; old(); lanes.fire('selection'); old(); lanes.fire('selection'); expect(call).toHaveBeenCalledTimes(2);
});
it('drops queued requests across off/on even if the original promise later settles', async () => {
  const pending = deferred(); const call = vi.fn(() => pending.promise); const lanes = createHapticLanes(() => backend(call));
  lanes.fire('selection'); lanes.fire('selection'); setHapticsEnabled(false); setHapticsEnabled(true);
  pending.resolve(); await flush(); expect(call).toHaveBeenCalledOnce();
});

it('expires staggered hung lanes independently and re-arms the watchdog for the next deadline', async () => {
  const sel1 = deferred(), sel2 = deferred(), hvy1 = deferred(), hvy2 = deferred();
  const calls: string[] = [];
  const custom: NativeHapticBackend = {
    selection: vi.fn().mockImplementationOnce(() => { calls.push('sel1'); return sel1.promise; }).mockImplementation(() => { calls.push('sel2'); return sel2.promise; }),
    impact: vi.fn().mockImplementationOnce(() => { calls.push('hvy1'); return hvy1.promise; }).mockImplementation(() => { calls.push('hvy2'); return hvy2.promise; }),
    notification: vi.fn(() => Promise.resolve()),
  };
  const lanes = createHapticLanes(() => custom);
  lanes.fire('selection');
  lanes.fire('selection'); // trailing on selection
  await flush(); // arm timer at t=1000
  await vi.advanceTimersByTimeAsync(400);
  lanes.fire('heavy');
  lanes.fire('heavy'); // trailing on heavy
  await flush(); // heavy deadline is t=1400; timer stays at t=1000
  await vi.advanceTimersByTimeAsync(600); // t=1000: selection expires, watchdog re-arms for t=1400
  expect(calls).toEqual(['sel1', 'hvy1']);
  // selection is free again, while heavy is still busy until t=1400.
  lanes.fire('selection');
  lanes.fire('heavy');
  expect(calls).toEqual(['sel1', 'hvy1', 'sel2']);
  await vi.advanceTimersByTimeAsync(400); // t=1400: heavy expires
  lanes.fire('heavy');
  expect(calls).toEqual(['sel1', 'hvy1', 'sel2', 'hvy2']);
  sel2.resolve(); hvy2.resolve(); await flush();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps the watchdog armed when one lane settles while another remains pending, then clears when idle', async () => {
  const sel = deferred(), hvy = deferred();
  const custom: NativeHapticBackend = {
    selection: vi.fn(() => sel.promise),
    impact: vi.fn(() => hvy.promise),
    notification: vi.fn(() => Promise.resolve()),
  };
  const lanes = createHapticLanes(() => custom);
  lanes.fire('selection');
  await flush();
  await vi.advanceTimersByTimeAsync(200);
  lanes.fire('heavy');
  await flush();
  // Settling selection while heavy is still hung leaves the watchdog active.
  sel.resolve();
  await flush();
  expect(vi.getTimerCount()).toBe(1);
  // Settling heavy before expiry cancels the watchdog immediately.
  hvy.resolve();
  await flush();
  expect(vi.getTimerCount()).toBe(0);
});

it('isolates lane state from Object.prototype pollution during sweep and reset', async () => {
  const polluted = '__haptic_polluted__';
  const sentinel = { token: 99, deadline: 0, trailing: true };
  Object.defineProperty(Object.prototype, polluted, { value: sentinel, configurable: true, enumerable: true, writable: true });
  const sel = deferred();
  const call = vi.fn(() => sel.promise);
  try {
    const lanes = createHapticLanes(() => backend(call));
    lanes.fire('selection');
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    const restore = lanes.install(null);
    restore();
  } finally {
    delete (Object.prototype as Record<string, unknown>)[polluted];
  }
  expect(call).toHaveBeenCalledOnce();
  expect(sentinel.token).toBe(99);
  expect(sentinel.trailing).toBe(true);
});

it('preserves next flight trailing flag when a synchronous thenable settles then throws', async () => {
  let calls = 0;
  const second = deferred();
  let lanes!: ReturnType<typeof createHapticLanes>;
  const custom: NativeHapticBackend = {
    selection() {
      calls++;
      if (calls === 1) {
        return {
          then(done: () => void) {
            lanes.fire('selection');
            done();
            lanes.fire('selection');
            throw new Error('late throw');
          },
        } as unknown as Promise<void>;
      }
      return second.promise;
    },
    impact: () => Promise.resolve(),
    notification: () => Promise.resolve(),
  };
  lanes = createHapticLanes(() => custom);
  lanes.fire('selection');
  second.resolve();
  await flush();
  expect(calls).toBe(3);
});

it('clamps backward clock jumps and expires deadline===0 when falling back to Date.now()', async () => {
  vi.useRealTimers();
  const origPerf = globalThis.performance;
  const origDateNow = Date.now;
  const origSetTimeout = globalThis.setTimeout;
  const origClearTimeout = globalThis.clearTimeout;
  const scheduled: Array<{ delay: number; fn: () => void }> = [];
  let fakeNow = 1_700_000_000_000;
  vi.stubGlobal('performance', undefined);
  Date.now = () => fakeNow;
  (globalThis as unknown as { setTimeout: unknown }).setTimeout = (fn: () => void, delay: number) => {
    const entry = { delay, fn };
    scheduled.push(entry);
    return entry;
  };
  (globalThis as unknown as { clearTimeout: unknown }).clearTimeout = (id: { delay: number; fn: () => void }) => {
    const index = scheduled.indexOf(id);
    if (index >= 0) scheduled.splice(index, 1);
  };
  try {
    const hung = new Promise<void>(() => {});
    const lanes = createHapticLanes(() => backend(() => hung));
    lanes.fire('selection');
    await Promise.resolve();
    fakeNow -= 3_600_000;
    scheduled.shift()?.fn();
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].delay).toBe(1000);

    scheduled.length = 0;
    const lanesZero = createHapticLanes(() => backend(() => hung));
    fakeNow = -1000;
    lanesZero.fire('selection');
    await Promise.resolve();
    fakeNow = 5000;
    scheduled.shift()?.fn();
    expect(scheduled).toHaveLength(0);
  } finally {
    vi.stubGlobal('performance', origPerf);
    Date.now = origDateNow;
    globalThis.setTimeout = origSetTimeout;
    globalThis.clearTimeout = origClearTimeout;
  }
});
