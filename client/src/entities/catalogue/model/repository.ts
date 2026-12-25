import type { Track } from '@/entities/track/@x/catalogue';

import type {
  CataloguePage,
  Facet,
  FacetKind,
  Release,
  ReleaseDetail,
  ReleaseQuery,
  ReleaseSource,
  TrackQuery,
} from './catalogue';

/** Port for the read-only track catalogue. A `signal` cancels a search that is no longer wanted. */
export interface CatalogueRepository {
  tracks(
    query: TrackQuery,
    cursor: string | null,
    signal?: AbortSignal,
  ): Promise<CataloguePage<Track>>;
  releases(
    query: ReleaseQuery,
    cursor: string | null,
    signal?: AbortSignal,
  ): Promise<CataloguePage<Release>>;
  release(source: ReleaseSource, releaseKey: string, signal?: AbortSignal): Promise<ReleaseDetail>;
  facets(kind: FacetKind, q: string, signal?: AbortSignal): Promise<readonly Facet[]>;
}
