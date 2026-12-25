"use client";

import {
  createElement, Fragment, isValidElement, memo, useEffect, useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type MouseEvent, type PointerEvent, type ReactElement,
} from 'react';
import type { HapticInput, TriggerOptions, WebHapticsOptions } from './types';
import { BrowserFeedback } from './preview';
import { useIOSNativeHapticsWhen } from './platform';
import type { FeedbackPreferences } from './feedback';
import { prepareFeedback } from './trigger';
import { cancelVibration, requestVibration } from './vibration';

const useCommittedEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;
/** Marks each target wrapper so nested targets can defer to the innermost one. */
const TARGET = 'data-haptic-target';
const NESTED = '[data-haptic-target]';
const NESTED_CONTROLS = 'button, a[href], input, select, textarea, [contenteditable], [role="button"]';
const PHYSICAL_INPUT_TYPES = /^(?:button|submit|reset)$/;
const OBSERVED_ATTRIBUTES = ['disabled', 'aria-disabled', 'inert', 'data-haptic-target', 'href', 'type', 'role', 'contenteditable'];
const OBSERVE_OPTIONS: MutationObserverInit = { subtree: true, childList: true, attributes: true, attributeFilter: OBSERVED_ATTRIBUTES };

const WRAPPER_STYLE: CSSProperties = { position: 'relative', display: 'inline-grid' };
const SWITCH_STYLE: CSSProperties = { appearance: 'auto', position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, pointerEvents: 'none' };
const LABEL_STYLE: CSSProperties = { position: 'absolute', inset: 0, cursor: 'inherit', touchAction: 'manipulation' };
const SWITCH_ATTR = { switch: '' };
const noop = () => {};

declare const process: { env: { NODE_ENV?: string } };

type HostProps = {
  disabled?: boolean;
  'aria-disabled'?: boolean | 'true' | 'false';
  onClick?: (event: MouseEvent<HTMLElement>) => void;
};

export interface HapticTargetProps {
  /**
   * One target element that renders exactly one DOM element. Its handlers, attributes, and ref are retained.
   * A child that renders several elements (such as a fragment) keeps its actions but gets no feedback.
   */
  children: ReactElement<HostProps>;
  /**
   * Opt into the iOS switch overlay for a button or link host. Defaults to false.
   * The overlay intercepts pointer events, forwards an untrusted click without its
   * original metadata, and exposes auxiliary clicks to ancestor capture handlers.
   * Leave off when the original event sequence matters.
   */
  iosPhysicalTap?: boolean;
  /** Enable feedback. Defaults to true. */
  enabled?: boolean;
  /** Host-owned HIG preferences; motion is independent from haptics. */
  preferences?: Pick<FeedbackPreferences, 'haptics'>;
  /** Application policy veto. */
  policyEnabled?: boolean;
  /** Disable feedback without disabling the original action. Defaults to false. */
  disabled?: boolean;
  /** Vibration preset or pattern; defaults to selection. iOS uses its system tick. */
  feedback?: HapticInput;
  /** Per-trigger intensity options. */
  triggerOptions?: TriggerOptions;
  /** Engine options, including desktop debug audio and its visible switch. */
  webHapticsOptions?: WebHapticsOptions;
  /** Positioning wrapper class. */
  className?: string;
  /** Override the wrapper's inline-grid layout. */
  style?: CSSProperties;
}

function isOwnTarget(target: Node, root: HTMLSpanElement): boolean {
  for (let el: Element | null = target.nodeType === 1 ? (target as Element) : target.parentElement; el && el !== root; el = el.parentElement) {
    if (el.hasAttribute(TARGET)) return false;
  }
  return true;
}

function hostDisabled(host: Element): boolean {
  if (host.getAttribute('aria-disabled') === 'true') return true;
  if (host.hasAttribute('disabled') && host.matches(':disabled')) return true;
  for (let el: Element | null = host; el; el = el.parentElement) {
    if (el.hasAttribute('inert')) return true;
    if (el !== host && el.tagName === 'FIELDSET' && el.hasAttribute('disabled') && host.matches(':disabled')) return true;
  }
  return false;
}

function isPhysicalTarget(host: Element): host is HTMLElement {
  if (host.namespaceURI !== 'http://www.w3.org/1999/xhtml') return false;
  const tag = host.tagName;
  const eligible = tag === 'BUTTON' || (tag === 'A' ? host.hasAttribute('href') : tag === 'INPUT' && PHYSICAL_INPUT_TYPES.test((host as HTMLInputElement).type));
  return eligible && (host.childElementCount === 0 || !host.querySelector(NESTED_CONTROLS));
}

/** The single rendered host, or null when the child rendered no element or more than one node. */
function readHost(root: HTMLSpanElement | null, nativeSwitch: HTMLInputElement | null, nativeLabel: HTMLLabelElement | null): Element | null {
  let host: Element | null = null;
  for (let node = root?.firstChild; node; node = node.nextSibling) {
    if (node === nativeSwitch || node === nativeLabel || node.nodeType === 8) continue;
    if (host || node.nodeType !== 1) return null;
    host = node as Element;
  }
  return host;
}

/** An inner target owns its own taps; an outer overlay would click the wrong element. */
function containsTarget(host: Element): boolean {
  return host.hasAttribute(TARGET) || (host.childElementCount > 0 && host.querySelector(NESTED) !== null);
}

/**
 * Shared per-root MutationObservers for opted-in iOS targets. Keeps mount/unmount O(N)
 * instead of O(N^2) ancestor observation, ignores overlay self-mutations, and releases
 * ShadowRoot observers as soon as their last target unmounts.
 */
interface RootObserver { observer: MutationObserver; count: number }
const overlayNodes = /* @__PURE__ */ new WeakSet<Node>();
const observedEntries = /* @__PURE__ */ new Map<HTMLSpanElement, () => void>();
const observedRoots = /* @__PURE__ */ new Map<Node, RootObserver>();

function isOverlayOnly(list: NodeList): boolean {
  for (let i = 0; i < list.length; i++) if (!overlayNodes.has(list[i])) return false;
  return true;
}

function markTargets(start: Element, dirty: Set<HTMLSpanElement> | undefined, descendants: boolean): Set<HTMLSpanElement> | undefined {
  if (descendants && start.childElementCount > 0) {
    if (observedEntries.size <= 16) {
      for (const root of observedEntries.keys()) {
        if (start.contains(root)) (dirty ??= new Set()).add(root);
      }
    } else {
      for (const nested of start.querySelectorAll(NESTED)) {
        if (observedEntries.has(nested as HTMLSpanElement)) (dirty ??= new Set()).add(nested as HTMLSpanElement);
      }
    }
  }
  for (let el: Element | null = start; el; el = el.parentElement) {
    if (observedEntries.has(el as HTMLSpanElement)) (dirty ??= new Set()).add(el as HTMLSpanElement);
  }
  return dirty;
}

function handleMutations(records: MutationRecord[]): void {
  let dirty: Set<HTMLSpanElement> | undefined;
  for (const record of records) {
    const target = record.target as Element;
    if (record.type === 'childList') {
      if (observedEntries.has(target as HTMLSpanElement) && isOverlayOnly(record.addedNodes) && isOverlayOnly(record.removedNodes)) continue;
      dirty = markTargets(target, dirty, false);
      for (const node of record.addedNodes) {
        if (node.nodeType === 1) dirty = markTargets(node as Element, dirty, true);
      }
    } else {
      const attr = record.attributeName;
      dirty = markTargets(target, dirty, attr === 'disabled' || attr === 'inert' || attr === TARGET);
    }
  }
  if (!dirty) return;
  for (const root of dirty) observedEntries.get(root)?.();
}

function retainRoot(node: Node): void {
  const entry = observedRoots.get(node);
  if (entry) { entry.count++; return; }
  const observer = new MutationObserver(handleMutations);
  observer.observe(node, OBSERVE_OPTIONS);
  observedRoots.set(node, { observer, count: 1 });
}

function releaseRoot(node: Node): void {
  const entry = observedRoots.get(node)!;
  if (--entry.count > 0) return;
  entry.observer.disconnect();
  observedRoots.delete(node);
}

function observeTarget(root: HTMLSpanElement, sync: () => void): () => void {
  observedEntries.set(root, sync);
  const rootNode = root.getRootNode();
  const doc = root.ownerDocument;
  retainRoot(doc);
  if (rootNode !== doc) retainRoot(rootNode);
  return () => {
    observedEntries.delete(root);
    releaseRoot(doc);
    if (rootNode !== doc) releaseRoot(rootNode);
  };
}

interface OverlayHandlers {
  setSwitch: (el: HTMLInputElement | null) => void;
  setLabel: (el: HTMLLabelElement | null) => void;
  focusHost: () => void;
  guardLabel: (event: MouseEvent<HTMLLabelElement>) => void;
  activateHost: (event: MouseEvent<HTMLInputElement>) => void;
  onPointerDown: (event: PointerEvent<HTMLLabelElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLLabelElement>) => void;
  onPointerCancel: () => void;
}

interface TargetState {
  feedback: HapticInput;
  triggerOptions: TriggerOptions | undefined;
  webHapticsOptions: WebHapticsOptions | undefined;
  blocked: boolean;
  engine: BrowserFeedback | null;
  nativeSwitch: HTMLInputElement | null;
  nativeLabel: HTMLLabelElement | null;
  gesture: { x: number; y: number; canceled: boolean } | null;
  warned: string | undefined;
  handlers: OverlayHandlers | null;
  prevStyle: CSSProperties | undefined;
  mergedStyle: CSSProperties | undefined;
}

function resolveActive(wrapper: { current: HTMLSpanElement | null }, state: TargetState, event: MouseEvent, clear: boolean): HTMLElement | null {
  event.stopPropagation();
  const host = readHost(wrapper.current, state.nativeSwitch, state.nativeLabel);
  const canceled = state.gesture?.canceled;
  if (clear) state.gesture = null;
  if (!host || !isPhysicalTarget(host) || canceled || hostDisabled(host)) {
    state.gesture = null;
    event.preventDefault();
    return null;
  }
  return host;
}

function createOverlayHandlers(wrapper: { current: HTMLSpanElement | null }, state: TargetState): OverlayHandlers {
  return {
    setSwitch(el) { if (el) overlayNodes.add(el); state.nativeSwitch = el; },
    setLabel(el) { if (el) overlayNodes.add(el); state.nativeLabel = el; },
    focusHost() { const host = readHost(wrapper.current, state.nativeSwitch, state.nativeLabel); if (host && isPhysicalTarget(host)) host.focus({ preventScroll: true }); },
    guardLabel(event) { resolveActive(wrapper, state, event, false); },
    activateHost(event) {
      const host = resolveActive(wrapper, state, event, true);
      if (!host) return;
      host.focus({ preventScroll: true });
      host.click();
      // The switch is already activated before an action can disable or unmount it.
    },
    onPointerDown(event) {
      state.gesture = { x: event.clientX, y: event.clientY, canceled: false };
      if (event.currentTarget.closest('[data-vaul-drawer]')) event.stopPropagation();
    },
    onPointerMove(event) {
      const start = state.gesture;
      if (start && !start.canceled) {
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (dx * dx + dy * dy > 64) start.canceled = true;
      }
    },
    onPointerCancel() { if (state.gesture) state.gesture.canceled = true; },
  };
}

const NativeOverlay = /* @__PURE__ */ memo(function NativeOverlay({ handlers }: { handlers: OverlayHandlers }): ReactElement {
  const switchId = useId();
  return createElement(
    Fragment,
    null,
    createElement('input', {
      ref: handlers.setSwitch,
      ...SWITCH_ATTR,
      id: switchId,
      type: 'checkbox',
      'aria-hidden': 'true',
      tabIndex: -1,
      onClick: handlers.activateHost,
      onFocus: handlers.focusHost,
      style: SWITCH_STYLE,
    }),
    createElement('label', {
      ref: handlers.setLabel,
      htmlFor: switchId,
      'aria-hidden': 'true',
      onClick: handlers.guardLabel,
      onPointerDown: handlers.onPointerDown,
      onPointerMove: handlers.onPointerMove,
      onPointerCancel: handlers.onPointerCancel,
      style: LABEL_STYLE,
    }),
  );
});

/** Add physical-tap feedback while keeping the original React target intact. */
export function HapticTarget({
  children, iosPhysicalTap = false, enabled: intentEnabled = true, preferences, policyEnabled = true, disabled = false, feedback = 'selection',
  triggerOptions, webHapticsOptions, className, style,
}: HapticTargetProps): ReactElement {
  if (!isValidElement(children)) throw new Error('HapticTarget expects exactly one React element child.');
  const enabled = intentEnabled && policyEnabled && (preferences?.haptics ?? true);
  const child = children;
  const native = useIOSNativeHapticsWhen(iosPhysicalTap);
  const wrapper = useRef<HTMLSpanElement>(null);
  const stateRef = useRef<TargetState | null>(null);
  const state = (stateRef.current ??= {
    feedback, triggerOptions, webHapticsOptions,
    blocked: true, engine: null, nativeSwitch: null, nativeLabel: null, gesture: null, warned: undefined, handlers: null,
    prevStyle: undefined, mergedStyle: undefined,
  });
  // Stay blocked until the committed host has been checked on the native path.
  const [blockedHost, setBlockedHost] = useState(true);

  useCommittedEffect(() => {
    // A suspended render must not change the visible target's event behavior.
    state.feedback = feedback;
    state.triggerOptions = triggerOptions;
    state.webHapticsOptions = webHapticsOptions;
    try {
      if (process.env.NODE_ENV !== 'production') {
        const root = wrapper.current!;
        let first: Node | null = null;
        let count = 0;
        for (let node = root.firstChild; node; node = node.nextSibling) {
          if (node === state.nativeSwitch || node === state.nativeLabel || node.nodeType === 8) continue;
          if (!first) first = node;
          count++;
        }
        const message = count > 1
          ? 'the child must render exactly one DOM element; feedback is disabled for this target.'
          : first?.nodeType === 1 && containsTarget(first as Element)
            ? 'nested targets are not supported; the innermost target handles taps inside it.'
            : native && first?.nodeType === 1 && !isPhysicalTarget(first as Element)
              ? 'iosPhysicalTap requires a button or link host without nested controls; the original target remains interactive.'
              : undefined;
        if (message !== state.warned) {
          state.warned = message;
          if (message) console.error(`HapticTarget: ${message}`);
        }
      }
    } catch { /* Unbundled browsers have no process global; diagnostics are optional. */ }
  });

  useCommittedEffect(() => {
    const updateBlocked = (next: boolean) => {
      // Skip redundant updates, such as the observer seeing the overlay's own insertion.
      if (state.blocked === next) return;
      state.blocked = next;
      setBlockedHost(next);
    };
    if (!native) {
      updateBlocked(true);
      return;
    }
    const root = wrapper.current!;
    const synchronize = () => {
      const host = readHost(root, state.nativeSwitch, state.nativeLabel);
      updateBlocked(!host || !isPhysicalTarget(host) || hostDisabled(host) || containsTarget(host));
    };
    const disconnect = observeTarget(root, synchronize);
    synchronize();
    return disconnect;
  }, [native]);

  const listenClick = !native && enabled && !disabled;
  useEffect(() => {
    if (!listenClick) return;
    const root = wrapper.current!;
    const requestFeedback = (event: Event) => {
      try {
        const options = state;
        const preview = Boolean(options.webHapticsOptions?.debug || options.webHapticsOptions?.showSwitch);
        if (!preview && typeof navigator.vibrate !== 'function') return;
        const host = readHost(root, options.nativeSwitch, options.nativeLabel);
        const target = event.target as Node | null;
        if (!host || !host.contains(target) || !isOwnTarget(target!, root) || hostDisabled(host)) return;
        if (preview) {
          options.engine ??= new BrowserFeedback(options.webHapticsOptions);
          void options.engine.trigger(options.feedback, options.triggerOptions).catch(noop);
        } else {
          const prepared = prepareFeedback(options.feedback, options.triggerOptions);
          if (prepared?.hasPulse) requestVibration(prepared.pattern, options);
        }
      } catch {
        // Feedback failure must leave the original action available.
      }
    };
    // Native capture runs before React's delegated handlers, including stopped clicks.
    root.addEventListener('click', requestFeedback, true);
    return () => { root.removeEventListener('click', requestFeedback, true); };
  }, [listenClick]);

  const debug = webHapticsOptions?.debug;
  const showSwitch = webHapticsOptions?.showSwitch;
  useEffect(() => () => {
    // Changing engine settings, platform, disablement, or unmounting releases active patterns/resources.
    if (state.engine) {
      state.engine.destroy();
      state.engine = null;
    } else {
      cancelVibration(state);
    }
  }, [native, debug, showSwitch, enabled, disabled]);

  const nativeTarget = native && enabled && !disabled && !blockedHost &&
    !child.props.disabled && child.props['aria-disabled'] !== true && child.props['aria-disabled'] !== 'true';
  const handlers = nativeTarget ? (state.handlers ??= createOverlayHandlers(wrapper, state)) : null;

  let wrapperStyle = WRAPPER_STYLE;
  if (style) {
    if (style !== state.prevStyle) {
      state.prevStyle = style;
      state.mergedStyle = style.position === 'static'
        ? { ...WRAPPER_STYLE, ...style, position: 'relative' }
        : { ...WRAPPER_STYLE, ...style };
    }
    wrapperStyle = state.mergedStyle!;
  }

  return createElement(
    'span',
    { ref: wrapper, 'data-haptic-target': '', className, style: wrapperStyle },
    child,
    handlers && createElement(NativeOverlay, { handlers }),
  );
}

/** Short alias for HapticTarget. */
export const Haptic = HapticTarget;
