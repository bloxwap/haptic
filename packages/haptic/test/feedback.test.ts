import { expect, it, vi } from 'vitest';
import { createNativeHapticAdapter, createHapticAdapter, semanticHaptics, type FeedbackEvent, type FeedbackPreferences, type HapticBackend, type SemanticHaptic } from '../src/feedback';
const event: FeedbackEvent = { id: '1', source: 'save', intent: 'activate', origin: 'keyboard' };
const preferences: FeedbackPreferences = { version: 1, haptics: true, sound: false, volume: 0, motion: false };
function setup() {
  const backend = { capability: { available: true, mechanism: 'native-haptics' as const, observed: false }, trigger: vi.fn(), cancel: vi.fn(), dispose: vi.fn() };
  return { backend, adapter: createHapticAdapter(backend) };
}
it('maps every HIG phase, preserving silent defaults and independent motion/sound', async () => {
  const { backend, adapter } = setup();
  expect(adapter.capability.observed).toBe(false);
  for (const intent of Object.keys(semanticHaptics) as FeedbackEvent['intent'][]) {
    backend.trigger.mockClear(); await adapter.play({ ...event, intent }, preferences);
    const cue = semanticHaptics[intent];
    if (cue) expect(backend.trigger).toHaveBeenCalledExactlyOnceWith(cue);
    else expect(backend.trigger).not.toHaveBeenCalled();
  }
  await adapter.play({ ...event, impact: 'heavy' }, preferences);
  expect(backend.trigger).toHaveBeenLastCalledWith('heavy');
  expect(backend.cancel).toHaveBeenCalledOnce();
});
it('gates preferences, eligibility, capabilities, background and disposal', async () => {
  const { backend, adapter } = setup();
  await adapter.play(event, { ...preferences, haptics: false });
  for (const flag of ['cancelled', 'disabled', 'busy', 'suppressed']) await adapter.play({ ...event, [flag]: true }, preferences);
  backend.capability.available = false; await adapter.play(event, preferences);
  backend.capability.available = true;
  await adapter.setBackground(true); await adapter.play(event, preferences);
  expect(backend.trigger).not.toHaveBeenCalled();
  await adapter.setBackground(false); await adapter.play(event, preferences);
  expect(backend.trigger).toHaveBeenCalledOnce();
  await adapter.cancel(); await adapter.dispose(); await adapter.dispose();
  await adapter.play(event, preferences);
  expect(backend.trigger).toHaveBeenCalledOnce(); expect(backend.dispose).toHaveBeenCalledOnce();
});
it('absorbs synchronous throws and asynchronous failures', async () => {
  const { backend, adapter } = setup();
  backend.trigger.mockImplementationOnce(() => { throw Error('unavailable'); }).mockRejectedValueOnce(Error('rejected'));
  await adapter.play(event, preferences); await adapter.play(event, preferences);
  backend.cancel.mockImplementationOnce(() => { throw Error('sync cancel'); }).mockRejectedValue(Error('cancel'));
  backend.dispose.mockImplementation(() => { throw Error('dispose'); });
  await adapter.play({ ...event, intent: 'cancel' }, preferences);
  await adapter.cancel(); await adapter.setBackground(true); await adapter.dispose();
});

it('bridges native selection, each impact and each notification without importing Expo', async () => {
  const facade = { ImpactFeedbackStyle: { Light: 'L', Medium: 'M', Heavy: 'H' }, NotificationFeedbackType: { Success: 'S', Warning: 'W', Error: 'E' }, selectionAsync: vi.fn().mockResolvedValue(undefined), impactAsync: vi.fn().mockResolvedValue(undefined), notificationAsync: vi.fn().mockResolvedValue(undefined) };
  const adapter = createNativeHapticAdapter(facade, { available: true, mechanism: 'native-haptics', observed: false });
  await adapter.play(event, preferences);
  expect(facade.selectionAsync).toHaveBeenCalledOnce();
  for (const impact of ['light', 'medium', 'heavy'] as const) await adapter.play({ ...event, impact }, preferences);
  expect(facade.impactAsync.mock.calls).toEqual([['L'], ['M'], ['H']]);
  for (const intent of ['success', 'warning', 'error'] as const) await adapter.play({ ...event, intent }, preferences);
  expect(facade.notificationAsync.mock.calls).toEqual([['S'], ['W'], ['E']]);
  await adapter.cancel(); await adapter.dispose();
});

it('maps every SemanticHaptic cue to exactly one Expo call', async () => {
  const impacts = ['light', 'medium', 'heavy'] as const;
  // Fails to compile if FeedbackEvent gains an impact this list does not exercise.
  const impactsCovered: [Exclude<NonNullable<FeedbackEvent['impact']>, typeof impacts[number]>] extends [never] ? true : false = true;
  expect(impactsCovered).toBe(true);
  const cases: { cue: SemanticHaptic; event: FeedbackEvent }[] = [
    ...(Object.keys(semanticHaptics) as FeedbackEvent['intent'][]).flatMap(intent => {
      const cue = semanticHaptics[intent];
      return cue ? [{ cue, event: { ...event, intent } }] : [];
    }),
    ...impacts.map(impact => ({ cue: impact, event: { ...event, impact } })),
  ];
  // Every member of the union is reached by some HIG event.
  const cuesCovered: [Exclude<SemanticHaptic, typeof semanticHaptics[keyof typeof semanticHaptics] | typeof impacts[number]>] extends [never] ? true : false = true;
  expect(cuesCovered).toBe(true);
  expect(new Set(cases.map(item => item.cue))).toEqual(new Set(['selection', 'success', 'warning', 'error', 'light', 'medium', 'heavy']));
  for (const { cue, event: input } of cases) {
    const facade = { ImpactFeedbackStyle: { Light: 'L', Medium: 'M', Heavy: 'H' }, NotificationFeedbackType: { Success: 'S', Warning: 'W', Error: 'E' }, selectionAsync: vi.fn().mockResolvedValue(undefined), impactAsync: vi.fn().mockResolvedValue(undefined), notificationAsync: vi.fn().mockResolvedValue(undefined) };
    await createNativeHapticAdapter(facade, { available: true, mechanism: 'native-haptics', observed: false }).play(input, preferences);
    const calls = facade.selectionAsync.mock.calls.length + facade.impactAsync.mock.calls.length + facade.notificationAsync.mock.calls.length;
    expect(calls, `cue ${cue}`).toBe(1);
  }
});

it('cancels despite disabled preferences, unavailable capability, background and event vetoes', async () => {
  const { backend, adapter } = setup();
  backend.capability.available = false;
  await adapter.setBackground(true); backend.cancel.mockClear();
  await adapter.play({ ...event, intent: 'cancel', cancelled: true, disabled: true, busy: true, suppressed: true }, { ...preferences, haptics: false });
  expect(backend.cancel).toHaveBeenCalledOnce();
});
it('disposes without waiting for a hung cancellation and makes every lifecycle method terminal', async () => {
  const { backend, adapter } = setup();
  backend.cancel.mockImplementation(() => new Promise(() => {}));
  await adapter.dispose(); expect(backend.dispose).toHaveBeenCalledOnce();
  backend.cancel.mockClear();
  await adapter.cancel(); await adapter.setBackground(true); await adapter.setBackground(false);
  await adapter.play({ ...event, intent: 'cancel' }, preferences); await adapter.dispose();
  expect(backend.cancel).not.toHaveBeenCalled(); expect(backend.dispose).toHaveBeenCalledOnce();
});

it('ignores prototype-chain intents and impacts safely', async () => {
  const { backend, adapter } = setup();
  await adapter.play({ ...event, intent: 'toString' as unknown as FeedbackEvent['intent'] }, preferences);
  await adapter.play({ ...event, intent: '__proto__' as unknown as FeedbackEvent['intent'] }, preferences);
  expect(backend.trigger).not.toHaveBeenCalled();

  const facade = {
    ImpactFeedbackStyle: { Light: 'L', Medium: 'M', Heavy: 'H' },
    NotificationFeedbackType: { Success: 'S', Warning: 'W', Error: 'E' },
    selectionAsync: vi.fn().mockResolvedValue(undefined),
    impactAsync: vi.fn().mockResolvedValue(undefined),
    notificationAsync: vi.fn().mockResolvedValue(undefined),
  };
  const nativeAdapter = createNativeHapticAdapter(facade, { available: true, mechanism: 'native-haptics', observed: false });
  await nativeAdapter.play({ ...event, impact: 'toString' as unknown as FeedbackEvent['impact'] }, preferences);
  expect(facade.selectionAsync).not.toHaveBeenCalled();
  expect(facade.impactAsync).not.toHaveBeenCalled();
  expect(facade.notificationAsync).not.toHaveBeenCalled();
});

it('rejects invalid impacts, wraps minimal thenables and truthy non-thenables, and handles nullish arguments', async () => {
  const { backend, adapter } = setup();
  for (const impact of ['__proto__', '', 'toString', null] as unknown as FeedbackEvent['impact'][]) {
    await adapter.play({ ...event, impact }, preferences);
  }
  expect(backend.trigger).not.toHaveBeenCalled();

  await expect(adapter.play(null as unknown as FeedbackEvent, preferences)).resolves.toBeUndefined();
  await expect(adapter.play(event, null as unknown as FeedbackPreferences)).resolves.toBeUndefined();
  expect(backend.trigger).not.toHaveBeenCalled();
  await expect(adapter.play({ ...event, intent: 'cancel' }, null as unknown as FeedbackPreferences)).resolves.toBeUndefined();
  expect(backend.cancel).toHaveBeenCalledOnce();

  const thenableAdapter = createHapticAdapter({
    capability: { available: true, mechanism: 'native-haptics', observed: false },
    trigger: () => ({ then(cb: () => void) { cb(); return undefined; } }) as unknown as Promise<void>,
    cancel: () => ({ then(cb: () => void) { cb(); return 42; } }) as unknown as Promise<void>,
    dispose: () => true as unknown as Promise<void>,
  });
  const playPromise = thenableAdapter.play(event, preferences);
  const cancelPromise = thenableAdapter.cancel();
  const disposePromise = thenableAdapter.dispose();
  expect(playPromise).toBeInstanceOf(Promise);
  expect(cancelPromise).toBeInstanceOf(Promise);
  expect(disposePromise).toBeInstanceOf(Promise);
  await expect(playPromise).resolves.toBeUndefined();
  await expect(cancelPromise).resolves.toBeUndefined();
  await expect(disposePromise).resolves.toBeUndefined();

  const missingCap = createHapticAdapter({
    capability: undefined as unknown as HapticBackend['capability'],
    trigger: vi.fn(), cancel: vi.fn(), dispose: vi.fn(),
  });
  await expect(missingCap.play(event, preferences)).resolves.toBeUndefined();
  await expect(adapter.play({ get intent() { throw new Error('boom'); } } as unknown as FeedbackEvent, preferences)).resolves.toBeUndefined();
  await expect(adapter.play(event, { get haptics() { throw new Error('boom'); } } as unknown as FeedbackPreferences)).resolves.toBeUndefined();
});
