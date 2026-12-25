import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import type { FacetKind, ReleaseQuery, ReleaseSource, TrackQuery } from './catalogue';
import type { CatalogueRepository } from './repository';

const catalogueKeys = { all: ['catalogue'] as const };

/** Query options of the catalogue read through `repository`. */
export const catalogueQueries = {
  tracks: (repository: CatalogueRepository, query: TrackQuery) =>
    infiniteQueryOptions({
      queryKey: [...catalogueKeys.all, 'tracks', query],
      queryFn: ({ pageParam, signal }) => repository.tracks(query, pageParam, signal),
      initialPageParam: null as string | null,
      getNextPageParam: (page) => page.nextCursor,
      placeholderData: keepPreviousData,
    }),
  releases: (repository: CatalogueRepository, query: ReleaseQuery) =>
    infiniteQueryOptions({
      queryKey: [...catalogueKeys.all, 'releases', query],
      queryFn: ({ pageParam, signal }) => repository.releases(query, pageParam, signal),
      initialPageParam: null as string | null,
      getNextPageParam: (page) => page.nextCursor,
      placeholderData: keepPreviousData,
    }),
  release: (repository: CatalogueRepository, source: ReleaseSource, releaseKey: string) =>
    queryOptions({
      queryKey: [...catalogueKeys.all, 'release', source, releaseKey],
      queryFn: ({ signal }) => repository.release(source, releaseKey, signal),
    }),
  facets: (repository: CatalogueRepository, kind: FacetKind, q: string) =>
    queryOptions({
      queryKey: [...catalogueKeys.all, 'facets', kind, q],
      queryFn: ({ signal }) => repository.facets(kind, q, signal),
      placeholderData: keepPreviousData,
    }),
};
