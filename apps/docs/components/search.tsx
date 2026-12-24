'use client';

import { useRef } from 'react';
import { useDocsSearch } from 'fumadocs-core/search/client';
import { staticClient } from 'fumadocs-core/search/client/orama-static';
import {
  SearchDialog, SearchDialogClose, SearchDialogContent, SearchDialogHeader,
  SearchDialogIcon, SearchDialogInput, SearchDialogList, SearchDialogOverlay,
  type SharedProps,
} from 'fumadocs-ui/components/dialog/search';
import { Alert, EmptyState } from '@bloxwap/hig/react/status';
import { asset } from '@/lib/site';

const searchClient = staticClient({ from: asset('/search.json') });

function NoResults() {
  return <div className="search-state" role="status">
    <EmptyState title="No matching pages" description="Try a prop such as iosPhysicalTap, a preset such as success, or a topic such as platforms." />
  </div>;
}

export default function StaticSearch(props: SharedProps) {
  const openerRef = useRef<HTMLElement | null>(null);
  const selectedRef = useRef(false);
  const { search, setSearch, query } = useDocsSearch({ client: searchClient });
  return <SearchDialog search={search} onSearchChange={setSearch} isLoading={query.isLoading} {...props} onSelect={() => { selectedRef.current = true; }}>
    <SearchDialogOverlay className="search-overlay" />
    <SearchDialogContent
      className="search-dialog"
      onOpenAutoFocus={() => {
        selectedRef.current = false;
        openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }}
      onCloseAutoFocus={event => {
        if (selectedRef.current) {
          selectedRef.current = false;
          event.preventDefault();
          return;
        }
        if (openerRef.current?.isConnected && !openerRef.current.closest('[inert]')) {
          event.preventDefault();
          openerRef.current.focus({ preventScroll: true });
        }
      }}
    >
      <SearchDialogHeader className="search-header">
        <SearchDialogIcon />
        <SearchDialogInput aria-label="Search documentation" />
        <SearchDialogClose />
      </SearchDialogHeader>
      <p role="status" className="search-status">{query.isLoading ? 'Searching…' : ''}</p>
      {query.error
        ? <div className="search-state">
          <Alert title="Search is unavailable" severity="error">
            <p>Use the documentation navigation, or open <a className="hig-link" href={asset('/llms.txt')}>llms.txt</a> for a plain list of pages.</p>
          </Alert>
        </div>
        : <SearchDialogList className="search-results" items={query.data === 'empty' ? null : query.data} Empty={NoResults} />}
    </SearchDialogContent>
  </SearchDialog>;
}
