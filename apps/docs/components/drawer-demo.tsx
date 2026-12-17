'use client';

import { Haptic } from '@bloxwap/haptic';
import { Button } from '@bloxwap/hig/react/button';
import { Drawer } from 'vaul';

interface DrawerDemoProps {
  enabled: boolean;
  open: boolean;
  count: number;
  onOpenChange: (open: boolean) => void;
  onAction: () => void;
}

export function DrawerDemo({ enabled, open, count, onOpenChange, onAction }: DrawerDemoProps) {
  return <Drawer.Root autoFocus open={open} onOpenChange={onOpenChange}>
    <Drawer.Portal>
      <Drawer.Overlay className="hig-backdrop" />
      <Drawer.Content id="haptic-drawer" className="drawer-content" onCloseAutoFocus={event => {
        event.preventDefault();
        document.getElementById('haptic-drawer-opener')?.focus({ preventScroll: true });
      }}>
        <Drawer.Title>Haptic inside a Vaul drawer</Drawer.Title>
        <Drawer.Description>Tap the target without starting an ancestor drag.</Drawer.Description>
        <div className="demo-actions"><Haptic enabled={enabled}><Button onClick={onAction}>Drawer action</Button></Haptic>
        <Drawer.Close className="hig-button" data-intent="secondary">Close drawer</Drawer.Close></div>
        <p role="status">Actions: {count}</p>
      </Drawer.Content>
    </Drawer.Portal>
  </Drawer.Root>;
}
