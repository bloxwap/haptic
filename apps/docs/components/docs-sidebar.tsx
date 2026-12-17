'use client';

import {
  Sidebar, SidebarProvider, SidebarTrigger, useSidebar,
  type SidebarProps, type SidebarProviderProps,
} from 'fumadocs-ui/layouts/docs/slots/sidebar';
import { createContext, useContext, useEffect, useRef, type ComponentProps, type RefObject } from 'react';

const OpenerContext = createContext<RefObject<HTMLButtonElement | null> | null>(null);
const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusableElements(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>(focusableSelector)).filter(element =>
    element.getClientRects().length > 0 && !element.closest('[inert]') && element.getAttribute('aria-hidden') !== 'true',
  );
}

function hasExternalDialog(sidebar: HTMLElement) {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).some(dialog => {
    if (dialog === sidebar || dialog.getAttribute('data-state') === 'closed' || dialog.hasAttribute('inert') || dialog.getClientRects().length === 0) return false;
    const style = getComputedStyle(dialog);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

export function DocsSidebarProvider(props: SidebarProviderProps) {
  const opener = useRef<HTMLButtonElement>(null);
  return <OpenerContext.Provider value={opener}><SidebarProvider {...props} /></OpenerContext.Provider>;
}

export function DocsSidebarTrigger(props: ComponentProps<'button'>) {
  const { open } = useSidebar();
  const opener = useContext(OpenerContext);
  return <SidebarTrigger {...props} aria-haspopup={open ? undefined : 'dialog'} onClickCapture={event => {
    if (!open && opener) opener.current = event.currentTarget;
    props.onClickCapture?.(event);
  }} />;
}

export function DocsSidebar(props: SidebarProps) {
  const { open, setOpen, mode } = useSidebar();
  const opener = useContext(OpenerContext);

  useEffect(() => {
    if (!open || mode !== 'drawer') return;
    const sidebar = document.getElementById('nd-sidebar-mobile');
    const layout = document.getElementById('nd-docs-layout');
    if (!sidebar || !layout) return;

    sidebar.removeAttribute('inert');
    sidebar.setAttribute('role', 'dialog');
    sidebar.setAttribute('aria-modal', 'true');
    sidebar.setAttribute('aria-label', 'Documentation navigation');
    sidebar.tabIndex = -1;

    const overlay = Array.from(layout.children).find(element =>
      element instanceof HTMLDivElement && element.hasAttribute('data-state') && element.classList.contains('inset-0'),
    );
    const background = [
      ...Array.from(layout.children).filter((element): element is HTMLElement =>
        element instanceof HTMLElement && element !== sidebar && element !== overlay,
      ),
      document.getElementById('docs-skip-link'),
    ].filter((element): element is HTMLElement => element !== null && !element.hasAttribute('inert'));
    for (const element of background) element.setAttribute('inert', '');

    const initialFocus = sidebar.querySelector<HTMLElement>('button[aria-label="Close Sidebar"]') ?? focusableElements(sidebar)[0];
    let returnFocus = initialFocus ?? sidebar;
    let nestedDialogOpen = false;
    const focusFrame = requestAnimationFrame(() => returnFocus.focus({ preventScroll: true }));
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && sidebar.contains(event.target)) returnFocus = event.target;
    };
    const observer = new MutationObserver(() => {
      if (hasExternalDialog(sidebar)) {
        nestedDialogOpen = true;
      } else if (nestedDialogOpen) {
        nestedDialogOpen = false;
        if (returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
      }
    });
    document.addEventListener('focusin', onFocusIn);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-state', 'inert', 'style'] });

    const onKeyDown = (event: KeyboardEvent) => {
      if (hasExternalDialog(sidebar)) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const elements = focusableElements(sidebar);
      const first = elements[0];
      const last = elements.at(-1);
      if (!first || !last) {
        event.preventDefault();
        sidebar.focus();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !sidebar.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !sidebar.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(focusFrame);
      observer.disconnect();
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('keydown', onKeyDown, true);
      for (const element of background) element.removeAttribute('inert');
      sidebar.setAttribute('inert', '');
      const target = opener?.current;
      if (target?.isConnected) target.focus({ preventScroll: true });
    };
  }, [open, setOpen, mode, opener]);

  return <Sidebar {...props} />;
}
