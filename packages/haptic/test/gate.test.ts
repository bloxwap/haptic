import { expect, it, vi } from 'vitest';
import { disabledRevision, hapticsEnabled, setHapticsEnabled, subscribeHapticsEnabled } from '../src/gate';

it('shares the gate between independently evaluated modules', async () => {
  const original = await import('../src/gate'); vi.resetModules(); const other = await import('../src/gate');
  const seen = vi.fn(); const unsubscribe = other.subscribeHapticsEnabled(seen);
  original.setHapticsEnabled(false); expect(other.hapticsEnabled()).toBe(false); expect(seen).toHaveBeenCalledExactlyOnceWith(false);
  unsubscribe();
});
it('queues nested changes and keeps notification arguments consistent with the readable state', () => {
  const seen: boolean[] = [];
  subscribeHapticsEnabled(on => { if (!on) setHapticsEnabled(true); });
  subscribeHapticsEnabled(on => { expect(hapticsEnabled()).toBe(on); seen.push(on); });
  setHapticsEnabled(false); expect(seen).toEqual([false, true]); expect(hapticsEnabled()).toBe(true);
});
it('uses a subscription snapshot and skips listeners removed before their turn', () => {
  const removed = vi.fn(), added = vi.fn(); let unsubscribe = () => {};
  subscribeHapticsEnabled(() => { unsubscribe(); subscribeHapticsEnabled(added); });
  unsubscribe = subscribeHapticsEnabled(removed);
  setHapticsEnabled(false); expect(removed).not.toHaveBeenCalled(); expect(added).not.toHaveBeenCalled();
  setHapticsEnabled(true); expect(added).toHaveBeenCalledExactlyOnceWith(true);
});

it('bounds oscillating reentrant subscribers so setHapticsEnabled never hangs', () => {
  let calls = 0;
  const unsubscribe = subscribeHapticsEnabled(on => {
    calls++;
    setHapticsEnabled(!on);
  });
  setHapticsEnabled(false);
  expect(calls).toBe(32);
  expect(typeof hapticsEnabled()).toBe('boolean');
  unsubscribe();
  setHapticsEnabled(false);
  expect(hapticsEnabled()).toBe(false);
  setHapticsEnabled(true);
  expect(hapticsEnabled()).toBe(true);
});

it('coerces non-boolean values without corrupting state or duplicating notifications', () => {
  const seen: boolean[] = [];
  const unsubscribe = subscribeHapticsEnabled(on => seen.push(on));
  setHapticsEnabled(undefined as unknown as boolean);
  expect(hapticsEnabled()).toBe(false);
  expect(typeof hapticsEnabled()).toBe('boolean');
  const revAfterUndefined = disabledRevision();
  setHapticsEnabled(NaN as unknown as boolean);
  setHapticsEnabled(NaN as unknown as boolean);
  setHapticsEnabled(0 as unknown as boolean);
  setHapticsEnabled(null as unknown as boolean);
  setHapticsEnabled('' as unknown as boolean);
  expect(hapticsEnabled()).toBe(false);
  expect(disabledRevision()).toBe(revAfterUndefined);
  expect(seen).toEqual([false]);
  setHapticsEnabled(1 as unknown as boolean);
  expect(hapticsEnabled()).toBe(true);
  expect(typeof hapticsEnabled()).toBe('boolean');
  expect(seen).toEqual([false, true]);
  unsubscribe();
});
