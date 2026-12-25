import type { Airing, Day } from '@/entities/day';

/** An hour from `start`, changed as needed. */
export const airingOf = (id: string, start: number, changes: Partial<Airing> = {}): Airing => ({
  id,
  start,
  end: start + 60,
  startMode: 'soft',
  programmeId: 'p1',
  programmeTitle: 'Crates',
  color: '#c98500',
  episodeId: `episode-${id}`,
  episodeNumber: 1,
  episodeTitle: null,
  manual: false,
  outdated: false,
  trackCount: 15,
  slotMs: 3_600_000,
  totalMs: 3_600_000,
  effectiveMs: 3_600_000,
  ...changes,
});

/** A ready day that the radio has. */
export const dayOf = (airings: readonly Airing[], changes: Partial<Day> = {}): Day => ({
  channelId: 1,
  date: '2026-12-25',
  ready: true,
  version: 3,
  sentVersion: 3,
  updatedAt: '2026-12-25T00:00:00Z',
  updatedBy: 'editor',
  airings,
  holes: [],
  warnings: [],
  ...changes,
});
