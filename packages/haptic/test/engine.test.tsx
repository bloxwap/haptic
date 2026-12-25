import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function desktop() {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Linux');
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 desktop');
}

function setVibrate(value: (() => boolean) | undefined) {
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value });
}

async function loadEngine(vibrate: (() => boolean) | undefined) {
  vi.resetModules();
  desktop();
  setVibrate(vibrate);
  return import('../src/haptic');
}

function trackFrames() {
  const pending = new Set<number>();
  let next = 1;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    pending.add(next);
    void callback;
    return next++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    pending.delete(id);
  });
  return pending;
}

class FakeAudioContext {
  sampleRate = 8000;
  destination = {};
  state = 'running';
  close = vi.fn(() => {
    this.state = 'closed';
    return Promise.resolve();
  });
  resume() { return Promise.resolve(); }
  createGain() {
    return { gain: { value: 0 }, connect() {} };
  }
  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(Math.max(1, length)) };
  }
  createBufferSource() {
    const source = {
      buffer: null as { getChannelData: (channel: number) => Float32Array } | null,
      connect() {},
      disconnect() {},
      start() {},
      onended: null as null | (() => void),
    };
    return source;
  }
}

function engineLabel() {
  return document.body.querySelector('label[data-haptic-preview]');
}

const trackedEngines: Array<{ destroy(): void }> = [];

function trackEngine<T extends { destroy(): void }>(engine: T): T {
  trackedEngines.push(engine);
  return engine;
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  while (trackedEngines.length) trackedEngines.pop()!.destroy();
  for (const label of document.body.querySelectorAll('label[data-haptic-preview]')) label.remove();
  vi.resetModules();
});

describe('browser feedback lifecycle', () => {
  it.each([{ debug: true }, { showSwitch: true }])('removes %j DOM and stops its animation frame on unmount', async webHapticsOptions => {
    const { Haptic } = await loadEngine(undefined);
    const pending = trackFrames();
    const contexts: FakeAudioContext[] = [];
    if (webHapticsOptions.debug) {
      vi.stubGlobal('AudioContext', class extends FakeAudioContext {
        constructor() {
          super();
          contexts.push(this);
        }
      });
    }
    const view = render(<Haptic webHapticsOptions={webHapticsOptions} feedback={1000}><button>Tap</button></Haptic>);
    await act(async () => { fireEvent.click(view.getByRole('button')); });
    expect(engineLabel()).not.toBeNull();
    expect(pending.size).toBeGreaterThan(0);
    view.unmount();
    expect(engineLabel()).toBeNull();
    expect(pending.size).toBe(0);
    if (webHapticsOptions.debug) expect(contexts.map(context => context.close)).toEqual([expect.any(Function)]);
    expect(contexts.every(context => context.state === 'closed')).toBe(true);
  });

  it('vibrates when navigator.vibrate appears after the engine module evaluates', async () => {
    const { Haptic } = await loadEngine(undefined);
    const vibrate = vi.fn(() => true);
    setVibrate(vibrate);
    const pending = trackFrames();
    const view = render(<Haptic><button>Tap</button></Haptic>);
    await act(async () => { fireEvent.click(view.getByRole('button')); });
    expect(vibrate).toHaveBeenCalledOnce();
    expect(engineLabel()).toBeNull();
    expect(pending.size).toBe(0);
    view.unmount();
  });

  it('does not mutate third-party support flags', async () => {
    const vibrate = vi.fn(() => true);
    const { Haptic } = await loadEngine(vibrate);
    const set = vi.spyOn(Reflect, 'set');
    const view = render(<Haptic><button>Tap</button></Haptic>);
    await act(async () => { fireEvent.click(view.getByRole('button')); });
    expect(vibrate).toHaveBeenCalledOnce();
    expect(engineLabel()).toBeNull();
    expect(set.mock.calls.filter(call => call[1] === 'isSupported')).toEqual([]);
    view.unmount();
  });
});

it('only cancels the actuator when the disposed component still owns it', async () => {
  const vibrate = vi.fn(() => true); const { Haptic } = await loadEngine(vibrate);
  const a = render(<Haptic><button>A</button></Haptic>), b = render(<Haptic feedback="buzz"><button>B</button></Haptic>);
  fireEvent.click(a.getByText('A')); fireEvent.click(b.getByText('B')); vibrate.mockClear();
  a.unmount(); expect(vibrate).not.toHaveBeenCalled(); b.unmount(); expect(vibrate).toHaveBeenCalledExactlyOnceWith(0);
});
it('component cleanup cannot cancel an imperative request through either public API', async () => {
  const vibrate = vi.fn(() => true); const { Haptic } = await loadEngine(vibrate);
  const { triggerHaptic } = await import('../src/trigger'); const { haptics } = await import('../src/web');
  for (const request of [() => triggerHaptic('buzz'), () => haptics.success()]) {
    const view = render(<Haptic><button>Target</button></Haptic>);
    fireEvent.click(view.getByText('Target')); await request(); vibrate.mockClear(); view.unmount(); expect(vibrate).not.toHaveBeenCalled();
  }
});
it('contains actuator failures during cleanup and keeps ownership on rejected requests', async () => {
  const vibrate = vi.fn(() => true); const { BrowserFeedback } = await import('../src/preview'); setVibrate(vibrate);
  const a = trackEngine(new BrowserFeedback()), b = trackEngine(new BrowserFeedback()); await a.trigger('selection');
  vibrate.mockReturnValueOnce(false); await b.trigger('selection'); b.destroy();
  setVibrate(undefined); expect(() => a.destroy()).not.toThrow();
});
it('never restarts a delayed preview after cancellation or destruction during audio resume', async () => {
  const { BrowserFeedback } = await import('../src/preview'); setVibrate(vi.fn(() => true));
  const frames = trackFrames();
  for (const operation of ['cancel', 'destroy'] as const) {
    let resolve!: () => void;
    vi.stubGlobal('AudioContext', class extends FakeAudioContext { state = 'suspended'; resume() { return new Promise<void>(yes => { resolve = yes; }); } });
    const engine = trackEngine(new BrowserFeedback({ debug: true }));
    const pending = engine.trigger([{ duration: 100, delay: 10 }]); engine[operation](); resolve(); await pending;
    expect(frames.size).toBe(0); engine.destroy(); expect(engineLabel()).toBeNull();
  }
});
it('rejects empty and invalid patterns and remains inert after destruction', async () => {
  const { BrowserFeedback } = await import('../src/preview'); const vibrate = vi.fn(() => true); setVibrate(vibrate);
  const engine = trackEngine(new BrowserFeedback()); await engine.trigger('missing'); await engine.trigger([]); await engine.trigger(0); engine.destroy(); engine.destroy(); await engine.trigger('selection');
  expect(vibrate).not.toHaveBeenCalled();
});
it('encodes component patterns with the corrected silent/full-strength timeline', async () => {
  const vibrate = vi.fn(() => true); const { Haptic } = await loadEngine(vibrate);
  const view = render(<Haptic feedback={[{ duration: 10, intensity: 1 }, { duration: 20, intensity: 0 }]}><button>Timeline</button></Haptic>);
  fireEvent.click(view.getByText('Timeline')); expect(vibrate).toHaveBeenCalledExactlyOnceWith([10, 20]); view.unmount();
});

it('runs preview delays and silent segments to completion, reusing audio and releasing each source', async () => {
  const { BrowserFeedback } = await import('../src/preview');
  setVibrate(undefined);
  vi.spyOn(performance, 'now').mockReturnValue(100);
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const disconnect = vi.fn();
  const sources = vi.fn(() => ({ buffer: null, connect() {}, disconnect, onended: null as (() => void) | null, start() { this.onended?.(); } }));
  const contexts = vi.fn();
  vi.stubGlobal('AudioContext', class extends FakeAudioContext {
    state = 'suspended';
    constructor() { super(); contexts(); }
    createBufferSource = sources;
  });
  const engine = trackEngine(new BrowserFeedback({ debug: true, showSwitch: true }));
  const pattern = [{ duration: 60, delay: 20 }, { duration: 40, intensity: 0 }, { duration: 60 }];
  await engine.trigger(pattern);
  const checkbox = engineLabel()!.querySelector('input')!;
  expect(checkbox.checked).toBe(false);
  for (const time of [110, 120, 125, 180, 230, 280]) frames.shift()!(time);
  expect(sources).toHaveBeenCalledTimes(2);
  expect(disconnect).toHaveBeenCalledTimes(2);
  expect(frames).toHaveLength(0);
  await engine.trigger('selection');
  expect(contexts).toHaveBeenCalledOnce();
  expect(document.querySelectorAll('[data-haptic-preview]')).toHaveLength(1);
  engine.destroy();
});

it('ignores stale frames without losing the replacement frame or mutating removed DOM', async () => {
  const { BrowserFeedback } = await import('../src/preview');
  setVibrate(undefined);
  vi.stubGlobal('AudioContext', undefined);
  const frames = new Map<number, FrameRequestCallback>();
  let next = 0;
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => { frames.set(++next, frame); return next; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const engine = trackEngine(new BrowserFeedback({ debug: true, showSwitch: true }));
  await engine.trigger(100);
  const stale = frames.get(1)!;
  await engine.trigger(200);
  const current = frames.get(2)!;
  const checkbox = engineLabel()!.querySelector('input')!;
  const checked = checkbox.checked;
  stale(performance.now());
  expect([...frames.keys()]).toEqual([2]);
  engine.destroy();
  current(performance.now());
  expect(frames.size).toBe(0);
  expect(checkbox.checked).toBe(checked);
  expect(engineLabel()).toBeNull();
});

it.each(['throw', 'reject'] as const)('contains preview failure and %s from audio cleanup', async failure => {
  const { BrowserFeedback } = await import('../src/preview');
  setVibrate(undefined);
  const frames = trackFrames();
  vi.stubGlobal('AudioContext', class extends FakeAudioContext {
    createBuffer(): never { throw new Error('Audio device unavailable'); }
    close = vi.fn(() => {
      if (failure === 'throw') throw new Error('Already closed');
      return Promise.reject(new Error('Close failed'));
    });
  });
  const engine = trackEngine(new BrowserFeedback({ debug: true }));
  await expect(engine.trigger(100)).resolves.toBeUndefined();
  expect(frames.size).toBe(0);
  expect(() => engine.destroy()).not.toThrow();
  await Promise.resolve();
  expect(engineLabel()).toBeNull();
});

it('absorbs AudioContext.resume() rejection without scheduling preview frames', async () => {
  const { BrowserFeedback } = await import('../src/preview');
  setVibrate(undefined);
  const frames = trackFrames();
  vi.stubGlobal('AudioContext', class extends FakeAudioContext {
    state = 'suspended';
    resume() { return Promise.reject(new Error('Autoplay blocked')); }
  });
  const engine = trackEngine(new BrowserFeedback({ debug: true }));
  await expect(engine.trigger('selection')).resolves.toBeUndefined();
  expect(frames.size).toBe(0);
  engine.destroy();
  expect(engineLabel()).toBeNull();
});

it('shares one ref-counted preview label, AudioContext, noise buffer, and GainNode across targets and interrupts concurrent previews', async () => {
  const { Haptic } = await loadEngine(undefined);
  const frames = trackFrames();
  const contexts: FakeAudioContext[] = [];
  const buffers = vi.fn();
  const gains: Array<{ gain: { value: number }; connect: () => void }> = [];
  vi.stubGlobal('AudioContext', class extends FakeAudioContext {
    constructor() {
      super();
      contexts.push(this);
    }
    createBuffer(channels: number, length: number) {
      buffers(channels, length);
      return super.createBuffer(channels, length);
    }
    createGain() {
      const node = super.createGain();
      gains.push(node);
      return node;
    }
  });

  const a = render(<Haptic webHapticsOptions={{ debug: true }} feedback={[{ duration: 1000, intensity: 0.4 }]}><button>A</button></Haptic>);
  const b = render(<Haptic webHapticsOptions={{ showSwitch: true }} feedback={[{ duration: 1000, intensity: 0.8 }]}><button>B</button></Haptic>);
  const c = render(<Haptic webHapticsOptions={{ debug: true }} feedback={[{ duration: 1000, intensity: 0.9 }]}><button>C</button></Haptic>);

  // Tapping A (debug only) creates 1 hidden label, 1 AudioContext, 1 buffer, 1 GainNode.
  await act(async () => { fireEvent.click(a.getByRole('button', { name: 'A' })); });
  expect(document.body.querySelectorAll('label[data-haptic-preview]')).toHaveLength(1);
  expect((engineLabel() as HTMLLabelElement).hidden).toBe(true);
  expect(contexts).toHaveLength(1);
  expect(buffers).toHaveBeenCalledTimes(1);
  expect(gains).toHaveLength(1);
  expect(gains[0].gain.value).toBe(0.4);
  expect(frames.size).toBe(1);

  // Tapping B (showSwitch only) reuses the same label (now visible), stops A's frame, and does not touch audio.
  await act(async () => { fireEvent.click(b.getByRole('button', { name: 'B' })); });
  expect(document.body.querySelectorAll('label[data-haptic-preview]')).toHaveLength(1);
  expect((engineLabel() as HTMLLabelElement).hidden).toBe(false);
  expect(contexts).toHaveLength(1);
  expect(frames.size).toBe(1);

  // Tapping C (debug only) reuses the shared AudioContext, buffer, and GainNode while scaling gain.
  await act(async () => { fireEvent.click(c.getByRole('button', { name: 'C' })); });
  expect(document.body.querySelectorAll('label[data-haptic-preview]')).toHaveLength(1);
  expect(contexts).toHaveLength(1);
  expect(buffers).toHaveBeenCalledTimes(1);
  expect(gains).toHaveLength(1);
  expect(gains[0].gain.value).toBe(0.9);
  expect(frames.size).toBe(1);

  // Unmounting B hides the shared label again while keeping it and the AudioContext alive for A and C.
  b.unmount();
  expect(engineLabel()).not.toBeNull();
  expect((engineLabel() as HTMLLabelElement).hidden).toBe(true);
  expect(contexts[0].state).toBe('running');

  // Unmounting A still keeps AudioContext alive for C.
  a.unmount();
  expect(engineLabel()).not.toBeNull();
  expect(contexts[0].state).toBe('running');

  // Unmounting the final holder removes the label, stops rAF, and closes the AudioContext.
  c.unmount();
  expect(engineLabel()).toBeNull();
  expect(frames.size).toBe(0);
  expect(contexts[0].state).toBe('closed');
});

it('contains vibration errors, AudioContext constructor errors, missing body, mutated options, and NaN rAF timestamps', async () => {
  const { BrowserFeedback } = await import('../src/preview');

  // 1. Throwing navigator.vibrate and absent navigator still allow visual preview to run cleanly.
  const frames = trackFrames();
  vi.stubGlobal('AudioContext', undefined);
  setVibrate(() => { throw new Error('blocked'); });
  const withThrowVibrate = trackEngine(new BrowserFeedback({ showSwitch: true }));
  await expect(withThrowVibrate.trigger('selection')).resolves.toBeUndefined();
  expect(engineLabel()).not.toBeNull();
  expect(frames.size).toBeGreaterThan(0);
  withThrowVibrate.destroy();

  const savedNav = globalThis.navigator;
  vi.stubGlobal('navigator', undefined);
  const withoutNav = trackEngine(new BrowserFeedback(null as unknown as undefined));
  await expect(withoutNav.trigger('selection')).resolves.toBeUndefined();
  withoutNav.destroy();
  vi.stubGlobal('navigator', savedNav);
  setVibrate(undefined);

  // 2. Throwing AudioContext constructor resolves cleanly; debug-only skips frames while showSwitch keeps visual preview.
  vi.stubGlobal('AudioContext', class { constructor() { throw new Error('AudioContext limit exceeded'); } });
  const debugOnly = trackEngine(new BrowserFeedback({ debug: true }));
  await expect(debugOnly.trigger('selection')).resolves.toBeUndefined();
  expect(frames.size).toBe(0);
  debugOnly.destroy();

  const debugAndSwitch = trackEngine(new BrowserFeedback({ debug: true, showSwitch: true }));
  await expect(debugAndSwitch.trigger('selection')).resolves.toBeUndefined();
  expect(frames.size).toBeGreaterThan(0);
  debugAndSwitch.destroy();
  expect(frames.size).toBe(0);
  vi.stubGlobal('AudioContext', undefined);

  // 3. Mutating options after construction cannot leak visibleHolders.
  const opts = { showSwitch: true };
  const a = trackEngine(new BrowserFeedback(opts));
  const b = trackEngine(new BrowserFeedback({ showSwitch: true }));
  await a.trigger(100);
  await b.trigger(100);
  opts.showSwitch = false;
  a.destroy();
  b.destroy();
  const c = trackEngine(new BrowserFeedback({ debug: true }));
  await c.trigger(100);
  expect((engineLabel() as HTMLLabelElement).hidden).toBe(true);
  c.destroy();

  // 4. Null document.body returns cleanly without throwing.
  const bodySpy = vi.spyOn(document, 'body', 'get').mockReturnValue(null as unknown as HTMLElement);
  try {
    const noBody = trackEngine(new BrowserFeedback({ showSwitch: true }));
    await expect(noBody.trigger('selection')).resolves.toBeUndefined();
    noBody.destroy();
  } finally {
    bodySpy.mockRestore();
  }

  // 5. NaN rAF timestamp terminates the animation loop immediately.
  const callbacks: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { callbacks.push(cb); return callbacks.length; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const nanEngine = trackEngine(new BrowserFeedback({ showSwitch: true }));
  await nanEngine.trigger(50);
  expect(callbacks).toHaveLength(1);
  callbacks.shift()!(NaN);
  expect(callbacks).toHaveLength(0);
  nanEngine.destroy();
});
