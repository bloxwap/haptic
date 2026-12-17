import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { useSidebar } from 'fumadocs-ui/layouts/docs/slots/sidebar';
import type { ReactNode } from 'react';
import { source } from '@/lib/source';
import { asset, layoutOptions } from '@/lib/site';
import { DocsSidebar, DocsSidebarProvider, DocsSidebarTrigger } from '@/components/docs-sidebar';

export default function Layout({ children }: { children: ReactNode }) {
  const { links: _links, ...options } = layoutOptions();
  return <DocsLayout {...options} tree={source.getPageTree()} slots={{ sidebar: {
    provider: DocsSidebarProvider,
    root: DocsSidebar,
    trigger: DocsSidebarTrigger,
    useSidebar,
  } }} sidebar={{
    defaultOpenLevel: 1,
    footer: <div className="docs-sidebar-footer">
      <a href="https://bloxwap.app" className="docs-app-link">Open Bloxwap <span aria-hidden="true">↗</span></a>
      <div className="docs-sidebar-links">
        <a href="https://bloxwap.github.io/">Bloxwap</a>
        <a href="https://bloxwap.github.io/privacy/">Privacy</a>
        <a href={asset('/llms.txt')}>llms.txt</a>
      </div>
    </div>,
  }}>{children}</DocsLayout>;
}
