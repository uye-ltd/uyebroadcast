import type { Track } from '@/entities/track/@x/catalogue';

/** Filters of the track search. */
export interface TrackQuery {
  readonly q: string;
  readonly tags: readonly string[];
  readonly labelKeys: readonly string[];
  readonly yearFrom: number | null;
  readonly yearTo: number | null;
  readonly durationMinMs: number | null;
  readonly durationMaxMs: number | null;
}

/** Filters of the release search. */
export interface ReleaseQuery {
  readonly q: string;
  readonly year: number | null;
  readonly label: string;
  /** Leaves out the other editions of a release. */
  readonly mainOnly: boolean;
}

export type ReleaseSource = 'spotify' | 'bandcamp';

export interface Release {
  readonly source: ReleaseSource;
  readonly releaseKey: string;
  readonly title: string;
  readonly artists: readonly string[];
  readonly year: number | null;
  readonly label: string | null;
  readonly coverUrl: string | null;
  readonly trackCount: number;
  readonly totalTracks: number | null;
  readonly durationMs: number | null;
  /** The catalogue holds only some of the tracks. */
  readonly incomplete: boolean;
}

export interface ReleaseDetail extends Release {
  readonly tracks: readonly Track[];
}

export type FacetKind = 'tag' | 'label';

/** A tag or a label that tracks can be filtered by. */
export interface Facet {
  readonly key: string;
  readonly name: string;
  readonly tracks: number;
}

export interface CataloguePage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}
