'use client';

import { useMemo } from 'react';
import { useDocsSearch } from 'fumadocs-core/search/client';
import { staticClient } from 'fumadocs-core/search/client/orama-static';
import {
  SearchDialog, SearchDialogClose, SearchDialogContent, SearchDialogHeader,
  SearchDialogIcon, SearchDialogInput, SearchDialogList, SearchDialogOverlay,
  type SharedProps,
} from 'fumadocs-ui/components/dialog/search';
import { asset } from '@/lib/site';

export default function StaticSearch(props: SharedProps) {
  const client = useMemo(() => staticClient({ from: asset('/search.json') }), []);
  const { search, setSearch, query } = useDocsSearch({ client });
  return <SearchDialog search={search} onSearchChange={setSearch} isLoading={query.isLoading} {...props}>
    <SearchDialogOverlay />
    <SearchDialogContent>
      <SearchDialogHeader className="search-header"><SearchDialogIcon /><SearchDialogInput /><SearchDialogClose /></SearchDialogHeader>
      <SearchDialogList items={query.data === 'empty' ? null : query.data} />
    </SearchDialogContent>
  </SearchDialog>;
}
