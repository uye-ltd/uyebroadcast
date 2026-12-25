import { toTrack } from '@/entities/track/@x/catalogue';
import {
  catalogueFacets,
  catalogueRelease,
  catalogueReleases,
  catalogueTracks,
} from '@/shared/api';
import type { ApiClient, ReleaseOut } from '@/shared/api';

import type { Release } from '../model/catalogue';
import type { CatalogueRepository } from '../model/repository';

const PAGE_SIZE = 50;

const toRelease = (dto: ReleaseOut): Release => ({
  source: dto.source,
  releaseKey: dto.release_key,
  title: dto.title,
  artists: dto.artists,
  year: dto.year,
  label: dto.label,
  coverUrl: dto.cover_url,
  trackCount: dto.track_count,
  totalTracks: dto.total_tracks,
  durationMs: dto.duration_ms,
  incomplete: dto.incomplete,
});

/** Leaves unset filters out of the query string. */
const set = <T>(value: T | null | ''): T | undefined =>
  value === null || value === '' ? undefined : value;

/** Catalogue repository backed by `/api/v1/catalogue`. */
export function createHttpCatalogueRepository(client: ApiClient): CatalogueRepository {
  const options = (signal: AbortSignal | undefined) => ({
    client,
    throwOnError: true as const,
    ...(signal === undefined ? {} : { signal }),
  });
  return {
    tracks: async (query, cursor, signal) => {
      const { data } = await catalogueTracks({
        ...options(signal),
        query: {
          limit: PAGE_SIZE,
          cursor: set(cursor),
          q: set(query.q),
          tags: [...query.tags],
          label_keys: [...query.labelKeys],
          year_from: set(query.yearFrom),
          year_to: set(query.yearTo),
          duration_min_ms: set(query.durationMinMs),
          duration_max_ms: set(query.durationMaxMs),
        },
      });
      return { items: data.items.map(toTrack), nextCursor: data.next_cursor };
    },
    releases: async (query, cursor, signal) => {
      const { data } = await catalogueReleases({
        ...options(signal),
        query: {
          limit: PAGE_SIZE,
          cursor: set(cursor),
          q: set(query.q),
          year: set(query.year),
          label: set(query.label),
          main_only: query.mainOnly,
        },
      });
      return { items: data.items.map(toRelease), nextCursor: data.next_cursor };
    },
    release: async (source, releaseKey, signal) => {
      const { data } = await catalogueRelease({
        ...options(signal),
        path: { source, release_key: releaseKey },
      });
      return { ...toRelease(data), tracks: data.tracks.map((item) => toTrack(item.track)) };
    },
    facets: async (kind, q, signal) => {
      const { data } = await catalogueFacets({
        ...options(signal),
        query: { kind, q: set(q) },
      });
      return data.items.map((item) => ({ key: item.key, name: item.name, tracks: item.tracks }));
    },
  };
}
