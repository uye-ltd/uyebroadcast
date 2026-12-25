import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { catalogueQueries, useCatalogueRepository } from '@/entities/catalogue';
import type { TrackQuery } from '@/entities/catalogue';
import type { Track } from '@/entities/track';
import { LoadMore } from '@/shared/ui';

import { ResultsState } from './results-state';
import { TrackResults } from './track-results';

/** Pages of tracks that match the query. */
export function TrackSearch({
  query,
  added,
  onAdd,
}: {
  readonly query: TrackQuery;
  readonly added: ReadonlySet<string>;
  readonly onAdd: (tracks: readonly Track[]) => void;
}): ReactNode {
  const search = useInfiniteQuery(catalogueQueries.tracks(useCatalogueRepository(), query));
  const tracks = search.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <ResultsState
      error={search.error}
      pending={search.isPending}
      empty={tracks.length === 0}
      onRetry={() => {
        void search.refetch();
      }}
    >
      <TrackResults label="Found tracks" tracks={tracks} added={added} onAdd={onAdd} />
      <LoadMore
        more={search.hasNextPage}
        loading={search.isFetchingNextPage}
        onMore={() => {
          void search.fetchNextPage();
        }}
      />
    </ResultsState>
  );
}
