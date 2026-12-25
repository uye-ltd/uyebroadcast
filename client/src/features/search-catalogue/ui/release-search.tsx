import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { catalogueQueries, useCatalogueRepository } from '@/entities/catalogue';
import type { ReleaseQuery } from '@/entities/catalogue';
import type { Track } from '@/entities/track';
import { LoadMore } from '@/shared/ui';

import { ReleaseItem } from './release-item';
import { ResultsState } from './results-state';

import styles from './track-picker.module.css';

/** Pages of releases that match the query. */
export function ReleaseSearch({
  query,
  added,
  onAdd,
}: {
  readonly query: ReleaseQuery;
  readonly added: ReadonlySet<string>;
  readonly onAdd: (tracks: readonly Track[]) => void;
}): ReactNode {
  const search = useInfiniteQuery(catalogueQueries.releases(useCatalogueRepository(), query));
  const releases = search.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <ResultsState
      error={search.error}
      pending={search.isPending}
      empty={releases.length === 0}
      onRetry={() => {
        void search.refetch();
      }}
    >
      <ul className={styles.results} aria-label="Found releases">
        {releases.map((release) => (
          <ReleaseItem
            key={`${release.source} ${release.releaseKey}`}
            release={release}
            added={added}
            onAdd={onAdd}
          />
        ))}
      </ul>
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
