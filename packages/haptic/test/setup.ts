import { afterEach, beforeAll, beforeEach, vi } from 'vitest';

let reactCleanup: (() => void) | undefined;

beforeAll(async () => {
  if (typeof document !== 'undefined') {
    ({ cleanup: reactCleanup } = await import('@testing-library/react'));
  }
});

afterEach(() => {
  reactCleanup?.();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  Reflect.deleteProperty(globalThis, Symbol.for('@bloxwap/haptic/gate/v1'));
  Reflect.deleteProperty(globalThis, Symbol.for('@bloxwap/haptic/vibration/v1'));
});
