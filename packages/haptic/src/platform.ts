"use client";

import { useSyncExternalStore } from 'react';

/** Select the native-switch path; this is routing, not a hardware capability test. */
export function isIOSWebKitWithoutVibration(
  navigatorLike: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): boolean {
  if (!navigatorLike) return false;
  try {
    if (typeof navigatorLike.vibrate === 'function') return false;
    const appleMobile = /iPhone|iPad|iPod/.test(navigatorLike.platform) ||
      (navigatorLike.platform === 'MacIntel' && navigatorLike.maxTouchPoints > 1);
    return appleMobile && /AppleWebKit/.test(navigatorLike.userAgent);
  } catch {
    return false;
  }
}

const noopSubscribe = () => () => {};
const serverSnapshot = () => false;

/**
 * Resolve routing on the first client-only render. Server rendering and the first
 * hydration render return false, then resolve client routing after hydration.
 */
export function useIOSNativeHaptics(): boolean {
  return useSyncExternalStore(noopSubscribe, isIOSWebKitWithoutVibration, serverSnapshot);
}

/** Internal variant that avoids reading navigator when iosPhysicalTap is not opted in. */
export function useIOSNativeHapticsWhen(enabled: boolean): boolean {
  return useSyncExternalStore(noopSubscribe, enabled ? isIOSWebKitWithoutVibration : serverSnapshot, serverSnapshot);
}
