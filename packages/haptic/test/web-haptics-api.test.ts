import { describe, expect, it, vi } from 'vitest';

async function load() {
  vi.resetModules();
  return import('../src');
}

describe('web haptics object', () => {
  it('vibrates each cue with its compiled preset and reuses the compiled array', async () => {
    const vibrate = vi.fn((_pattern: number[]) => true);
    vi.stubGlobal('navigator', { vibrate });
    const { haptics, useHaptics, triggerHaptic } = await load();
    expect(useHaptics()).toBe(haptics);
    haptics.selection(); haptics.selection();
    haptics.light(); haptics.medium(); haptics.heavy(); haptics.success(); haptics.warning(); haptics.error();
    expect(vibrate).toHaveBeenCalledTimes(8);
    expect(vibrate.mock.calls[0][0]).toBe(vibrate.mock.calls[1][0]);
    // Same output as the documented imperative API for every cue.
    const reference = vi.fn((_pattern: number[]) => true);
    vi.stubGlobal('navigator', { vibrate: reference });
    for (const cue of ['selection', 'selection', 'light', 'medium', 'heavy', 'success', 'warning', 'error'] as const) await triggerHaptic(cue);
    expect(vibrate.mock.calls).toEqual(reference.mock.calls);
  });

  it('does nothing when disabled, unavailable, or before user activation', async () => {
    const vibrate = vi.fn(() => true);
    const { haptics, setHapticsEnabled } = await load();
    vi.stubGlobal('navigator', { vibrate });
    setHapticsEnabled(false);
    haptics.success();
    setHapticsEnabled(true);
    vi.stubGlobal('navigator', { vibrate, userActivation: { hasBeenActive: false, isActive: false } });
    haptics.success();
    vi.stubGlobal('navigator', { platform: 'iPhone', userAgent: 'AppleWebKit', maxTouchPoints: 5 });
    haptics.success();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('is a no-op without a navigator, as during server rendering', async () => {
    const { haptics } = await load();
    vi.stubGlobal('navigator', undefined);
    expect(() => haptics.selection()).not.toThrow();
  });

  it('swallows Vibration API failures', async () => {
    vi.stubGlobal('navigator', { vibrate: () => { throw new Error('blocked'); } });
    const { haptics } = await load();
    expect(() => haptics.heavy()).not.toThrow();
  });

  it('recovers when userActivation.hasBeenActive flips true and stops polling afterward', async () => {
    const vibrate = vi.fn(() => true);
    let active = false;
    const reads = vi.fn(() => active);
    const userActivation = Object.defineProperty({}, 'hasBeenActive', { get: reads });
    vi.stubGlobal('navigator', { vibrate, userActivation });
    const { haptics } = await load();
    haptics.selection();
    expect(vibrate).not.toHaveBeenCalled();
    expect(reads).toHaveBeenCalledTimes(1);
    active = true;
    haptics.selection();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(reads).toHaveBeenCalledTimes(2);
    haptics.selection();
    expect(vibrate).toHaveBeenCalledTimes(2);
    expect(reads).toHaveBeenCalledTimes(2);
  });

  it('ignores Object.prototype pollution on compiled preset cache and tolerates null/throwing navigator', async () => {
    const vibrate = vi.fn((_pattern: number[]) => true);
    vi.stubGlobal('navigator', { vibrate });
    const { haptics } = await load();
    Object.defineProperty(Object.prototype, 'warning', { value: 'HIJACKED_PATTERN', configurable: true, writable: true });
    try {
      haptics.warning();
      expect(vibrate).toHaveBeenCalledOnce();
      expect(Array.isArray(vibrate.mock.calls[0][0])).toBe(true);
    } finally {
      delete (Object.prototype as Record<string, unknown>).warning;
    }

    vi.stubGlobal('navigator', null);
    expect(() => haptics.selection()).not.toThrow();

    const fresh = await load();
    vi.stubGlobal('navigator', {
      vibrate: () => true,
      get userActivation() { throw new Error('blocked'); },
    });
    expect(() => fresh.haptics.selection()).not.toThrow();
  });
});
