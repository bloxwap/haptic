'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckIcon } from '@bloxwap/hig/react/brand';
import { IconButton } from '@bloxwap/hig/react/button';
import { Tabs } from '@bloxwap/hig/react/navigation';

const managers = [
  { name: 'bun', command: 'bun add @bloxwap/haptic' },
  { name: 'npm', command: 'npm install @bloxwap/haptic' },
  { name: 'pnpm', command: 'pnpm add @bloxwap/haptic' },
  { name: 'yarn', command: 'yarn add @bloxwap/haptic' },
];

function CopyIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>;
}

/** Package-manager tabs and copy action use HIG Tabs/IconButton; the commands stay SDK-owned. */
export function InstallCommand() {
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const [selected, setSelected] = useState('bun');
  const [copyResult, setCopyResult] = useState<{ command: string; success: boolean } | null>(null);
  const commandRef = useRef<HTMLElement>(null);
  const command = managers.find(manager => manager.name === selected)!.command;
  const result = copyResult?.command === command ? copyResult : null;

  useEffect(() => {
    if (!copyResult) return;
    const timer = window.setTimeout(() => setCopyResult(null), copyResult.success ? 2000 : 5000);
    return () => window.clearTimeout(timer);
  }, [copyResult]);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyResult({ command: text, success: true });
    } catch {
      setCopyResult({ command: text, success: false });
      commandRef.current?.focus();
    }
  }

  return <div className="package-install">
    <Tabs
      label="Package manager"
      value={selected}
      onValueChange={value => { setSelected(value); setCopyResult(null); }}
      items={managers.map(manager => ({
        value: manager.name,
        label: manager.name,
        disabled: !ready,
        content: <div className="install-command">
          <span className="install-prompt" aria-hidden="true">$</span>
          <code ref={manager.name === selected ? commandRef : undefined} tabIndex={0} onFocus={event => {
            const range = document.createRange();
            range.selectNodeContents(event.currentTarget);
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
          }}>{manager.command}</code>
          <IconButton intent="ghost" label="Copy install command" disabled={!ready} title={result?.success ? 'Copied!' : 'Copy command'} onClick={() => copy(manager.command)}>
            {result?.success && manager.command === command ? <CheckIcon /> : <CopyIcon />}
          </IconButton>
        </div>,
      }))}
    />
    <span role="status" className={result && !result.success ? 'install-feedback' : 'hig-sr-only'}>
      {result ? result.success ? 'Command copied to clipboard.' : 'Could not copy automatically. The command is selected; use your keyboard copy shortcut.' : ''}
    </span>
    <p className="install-platforms">React 18 &amp; 19 · React Native · SSR-safe · ESM + CommonJS</p>
  </div>;
}
