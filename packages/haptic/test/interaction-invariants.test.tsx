import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Haptic } from '../src/haptic';

function ios() {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('iPhone');
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('AppleWebKit');
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: undefined });
}
it('preserves pointer handlers, original click metadata and one ancestor capture by default on iOS', () => {
  ios(); const pointer = vi.fn(), capture = vi.fn(), action = vi.fn();
  const view = render(<div onClickCapture={capture}><Haptic><button onPointerDown={pointer} onClick={action}>Action</button></Haptic></div>);
  expect(view.container.querySelector('input, label')).toBeNull();
  fireEvent.pointerDown(view.getByRole('button'));
  fireEvent.click(view.getByRole('button'), { ctrlKey: true, detail: 2, clientX: 50 });
  expect(pointer).toHaveBeenCalledOnce(); expect(capture).toHaveBeenCalledOnce();
  expect(action.mock.calls[0][0]).toMatchObject({ ctrlKey: true, detail: 2, clientX: 50 });
});
it('leaves unsupported opted-in targets interactive without an overlay', () => {
  ios(); const errors = vi.spyOn(console, 'error').mockImplementation(() => {}), action = vi.fn();
  const view = render(<><Haptic iosPhysicalTap><div><button onClick={action}>Nested</button></div></Haptic><Haptic iosPhysicalTap><svg data-testid="svg" onClick={action} /></Haptic></>);
  expect(view.container.querySelector('input, label')).toBeNull();
  fireEvent.click(view.getByRole('button')); fireEvent.click(view.getByTestId('svg'));
  expect(action).toHaveBeenCalledTimes(2); expect(errors).toHaveBeenCalledTimes(2);
});
it('rejects stale overlay activation after replacement by an unsupported element', async () => {
  ios(); vi.spyOn(console, 'error').mockImplementation(() => {});
  const view = render(<Haptic iosPhysicalTap><button>Replace</button></Haptic>);
  const input = view.container.querySelector('input')!, label = view.container.querySelector('label')!;
  await act(async () => {
    view.getByRole('button').replaceWith(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    fireEvent.click(input); fireEvent.click(label); fireEvent.focus(input);
  });
  expect(view.container.querySelector('input')).toBeNull();
});
it.each(['fieldset', 'inert'])('tracks inherited %s restrictions in both directions', async kind => {
  ios(); const container = document.createElement(kind === 'fieldset' ? 'fieldset' : 'div');
  const attribute = kind === 'fieldset' ? 'disabled' : 'inert';
  container.setAttribute(attribute, ''); document.body.append(container);
  let view: { unmount(): void } | undefined;
  try {
    view = render(<Haptic iosPhysicalTap><button>Target</button></Haptic>, { container });
    expect(container.querySelector('input[switch]')).toBeNull();
    await act(async () => { container.removeAttribute(attribute); });
    await waitFor(() => expect(container.querySelector('input[switch]')).not.toBeNull());
    await act(async () => { container.setAttribute(attribute, ''); });
    await waitFor(() => expect(container.querySelector('input[switch]')).toBeNull());
  } finally {
    view?.unmount();
    container.remove();
  }
});
it('observes a new ancestor chain after a target is moved', async () => {
  ios(); const view = render(<Haptic iosPhysicalTap><button>Move</button></Haptic>);
  const ancestor = document.createElement('fieldset'); document.body.append(ancestor);
  try {
    await act(async () => { ancestor.append(view.container); });
    await act(async () => { ancestor.disabled = true; });
    await waitFor(() => expect(view.container.querySelector('input[switch]')).toBeNull());
    await act(async () => { ancestor.disabled = false; });
    await waitFor(() => expect(view.container.querySelector('input[switch]')).not.toBeNull());
  } finally {
    view.unmount();
    ancestor.remove();
  }
});
it('enables and removes the physical overlay when the explicit opt-in changes', () => {
  ios(); const view = render(<Haptic><button>Target</button></Haptic>);
  expect(view.container.querySelector('input')).toBeNull();
  view.rerender(<Haptic iosPhysicalTap><button>Target</button></Haptic>); expect(view.container.querySelector('input')).not.toBeNull();
  view.rerender(<Haptic><button>Target</button></Haptic>); expect(view.container.querySelector('input')).toBeNull();
});
it('supports links, button inputs, and rich button children while rejecting text inputs and nested controls', () => {
  ios(); vi.spyOn(console, 'error').mockImplementation(() => {});
  const view = render(<>
    <Haptic iosPhysicalTap><a href="#ok">Link</a></Haptic>
    <Haptic iosPhysicalTap><input type="button" value="Btn" /></Haptic>
    <Haptic iosPhysicalTap><button><span>Nested text</span></button></Haptic>
    <Haptic iosPhysicalTap><input type="text" /></Haptic>
    <Haptic iosPhysicalTap><button><input type="checkbox" /></button></Haptic>
  </>);
  expect(view.container.querySelectorAll('input[switch]')).toHaveLength(3);
});
it('shares one MutationObserver across opted-in targets and skips non-opted-in siblings', async () => {
  ios();
  const observer = vi.spyOn(globalThis, 'MutationObserver');
  const fieldset = document.createElement('fieldset'); document.body.append(fieldset);
  let view: { unmount(): void } | undefined;
  try {
    view = render(<><Haptic iosPhysicalTap><button>Opted</button></Haptic><Haptic><button>Plain</button></Haptic></>, { container: fieldset });
    expect(observer).toHaveBeenCalledTimes(1);
    expect(fieldset.querySelectorAll('input[switch]')).toHaveLength(1);
    await act(async () => { fieldset.disabled = true; });
    await waitFor(() => expect(fieldset.querySelector('input[switch]')).toBeNull());
  } finally {
    view?.unmount();
    fieldset.remove();
  }
});

it('observes ShadowRoot targets independently and releases detached ShadowRoot observers on unmount', async () => {
  ios();
  const observed: Node[] = [];
  const active = new Map<MutationObserver, Node>();
  const disconnected: Node[] = [];
  const Original = globalThis.MutationObserver;
  vi.stubGlobal('MutationObserver', class extends Original {
    observe(target: Node, options?: MutationObserverInit) {
      if (options?.attributeFilter?.includes('data-haptic-target')) {
        observed.push(target);
        active.set(this, target);
      }
      return super.observe(target, options);
    }
    disconnect() {
      const target = active.get(this);
      if (target) {
        disconnected.push(target);
        active.delete(this);
      }
      return super.disconnect();
    }
  });
  const docView = render(<Haptic iosPhysicalTap><button>Doc</button></Haptic>);
  const shadowHost = document.createElement('div');
  document.body.append(shadowHost);
  const unrelated = document.createElement('div');
  let viewA: { unmount(): void } | undefined;
  let viewB: { unmount(): void } | undefined;
  try {
    const shadowRoot = shadowHost.attachShadow({ mode: 'open' });
    const fieldset = document.createElement('fieldset');
    shadowRoot.append(fieldset);
    const shadowA = document.createElement('div');
    const shadowB = document.createElement('div');
    fieldset.append(shadowA, shadowB);

    const renderedA = render(<Haptic iosPhysicalTap><button>Shadow A</button></Haptic>, { container: shadowA });
    const renderedB = render(<Haptic iosPhysicalTap><button>Shadow B</button></Haptic>, { container: shadowB });
    viewA = renderedA;
    viewB = renderedB;
    expect(observed).toEqual([document, shadowRoot]);
    expect(shadowRoot.querySelectorAll('input[switch]')).toHaveLength(2);

    await act(async () => { fieldset.disabled = true; });
    await waitFor(() => expect(shadowRoot.querySelectorAll('input[switch]')).toHaveLength(0));
    await act(async () => { fieldset.disabled = false; });
    await waitFor(() => expect(shadowRoot.querySelectorAll('input[switch]')).toHaveLength(2));

    // Unmounting one shadow target keeps the shared ShadowRoot observer alive.
    renderedA.unmount();
    expect(disconnected).toEqual([]);
    // Unmounting the last shadow target immediately releases the ShadowRoot observer while document stays observed.
    renderedB.unmount();
    expect(disconnected).toEqual([shadowRoot]);
    // Unrelated DOM mutations do not disturb the remaining document target.
    unrelated.append(document.createElement('span'));
    await act(async () => { document.body.append(unrelated); });
    expect(docView.container.querySelector('input[switch]')).not.toBeNull();
    unrelated.remove();

    docView.unmount();
    expect(disconnected).toEqual([shadowRoot, document]);
  } finally {
    viewA?.unmount();
    viewB?.unmount();
    docView.unmount();
    unrelated.remove();
    shadowHost.remove();
  }
});

it('tracks ancestor mutations across more than sixteen opted-in targets', async () => {
  ios();
  const fieldset = document.createElement('fieldset');
  document.body.append(fieldset);
  const extra = document.createElement('div');
  let view: { unmount(): void } | undefined;
  try {
    const items = Array.from({ length: 18 }, (_, i) => i);
    view = render(
      <>{items.map(i => <Haptic key={i} iosPhysicalTap><button>Item {i}</button></Haptic>)}<Haptic><button>Plain</button></Haptic></>,
      { container: fieldset },
    );
    expect(fieldset.querySelectorAll('input[switch]')).toHaveLength(18);
    // Dynamically add an unrelated element and a disabled ancestor toggle with >16 observed targets.
    extra.append(document.createElement('span'));
    await act(async () => { fieldset.append(extra); fieldset.disabled = true; });
    await waitFor(() => expect(fieldset.querySelectorAll('input[switch]')).toHaveLength(0));
    await act(async () => { fieldset.disabled = false; });
    await waitFor(() => expect(fieldset.querySelectorAll('input[switch]')).toHaveLength(18));
  } finally {
    extra.remove();
    view?.unmount();
    fieldset.remove();
  }
});
