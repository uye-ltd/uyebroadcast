import type { Facet, ReleaseQuery, TrackQuery } from '@/entities/catalogue';

/** What the editor has typed and chosen; the queries are derived from it. */
export interface Filters {
  readonly q: string;
  readonly tags: readonly Facet[];
  readonly labels: readonly Facet[];
  readonly yearFrom: number | null;
  readonly yearTo: number | null;
  readonly minutesFrom: number | null;
  readonly minutesTo: number | null;
  readonly releaseYear: number | null;
  readonly releaseLabel: string;
  readonly allEditions: boolean;
}

export const NO_FILTERS: Filters = {
  q: '',
  tags: [],
  labels: [],
  yearFrom: null,
  yearTo: null,
  minutesFrom: null,
  minutesTo: null,
  releaseYear: null,
  releaseLabel: '',
  allEditions: false,
};

const milliseconds = (minutes: number | null): number | null =>
  minutes === null ? null : Math.round(minutes * 60_000);

export const trackQueryOf = (filters: Filters): TrackQuery => ({
  q: filters.q.trim(),
  tags: filters.tags.map((tag) => tag.key),
  labelKeys: filters.labels.map((label) => label.key),
  yearFrom: filters.yearFrom,
  yearTo: filters.yearTo,
  durationMinMs: milliseconds(filters.minutesFrom),
  durationMaxMs: milliseconds(filters.minutesTo),
});

export const releaseQueryOf = (filters: Filters): ReleaseQuery => ({
  q: filters.q.trim(),
  year: filters.releaseYear,
  label: filters.releaseLabel.trim(),
  mainOnly: !filters.allEditions,
});

/** How many track filters narrow the search, for the closed filter panel. */
export const trackFilterCount = (filters: Filters): number =>
  filters.tags.length +
  filters.labels.length +
  [filters.yearFrom, filters.yearTo, filters.minutesFrom, filters.minutesTo].filter(
    (value) => value !== null,
  ).length;

export const releaseFilterCount = (filters: Filters): number =>
  [filters.releaseYear !== null, filters.releaseLabel !== '', filters.allEditions].filter(Boolean)
    .length;
