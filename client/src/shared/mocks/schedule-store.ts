import type { ChannelOut, EpisodeOut, ProgrammeOut, TrackOut, WindowIo } from '@/shared/api';

import { TRACK_LIST, tracksFor } from './catalogue-data';
import type { StoredPlan } from './day-engine';

export type StoredProgramme = Omit<ProgrammeOut, 'next_episode_number'>;

export interface StoredEpisode {
  readonly id: string;
  readonly programme_id: string;
  readonly number: number;
  readonly title: string | null;
  readonly description: string;
  readonly cover_id: string | null;
  readonly status: 'draft' | 'ready';
  readonly version: number;
  readonly created_at: string;
  readonly tracks: readonly TrackOut[];
}

export interface StoredDay {
  readonly version: number;
  readonly windows: readonly WindowIo[];
}

/** What the mock server remembers until the page is reloaded. */
export interface Store {
  readonly programmes: Map<string, StoredProgramme>;
  readonly episodes: Map<string, StoredEpisode>;
  readonly covers: Map<string, Blob>;
  readonly channels: Map<number, ChannelOut>;
  /** Rules by `<channel>:<weekday or date>`. */
  readonly days: Map<string, StoredDay>;
  /** Built days by `<channel>:<date>`. */
  readonly plans: Map<string, StoredPlan>;
}

export const uuid = (): string => crypto.randomUUID();

const NOISE_LIMIT_MS = 5 * 60 * 1000;

const totals = (store: Store, episode: StoredEpisode) => {
  const programme = store.programmes.get(episode.programme_id);
  if (programme === undefined) {
    throw new Error('A mock episode has no programme');
  }
  const slot = programme.duration_minutes * 60_000;
  const total = episode.tracks.reduce((sum, track) => sum + (track.duration_ms ?? 0), 0);
  const unknown = episode.tracks.filter((track) => track.duration_ms === null).length;
  return { programme, slot, total, unknown };
};

export const canBeReady = (store: Store, episode: StoredEpisode): boolean => {
  const { slot, total, unknown } = totals(store, episode);
  return episode.tracks.length > 0 && unknown === 0 && total >= slot - NOISE_LIMIT_MS;
};

const fit = (total: number, slot: number) => {
  if (total >= slot) {
    return 'ok';
  }
  return total >= slot - NOISE_LIMIT_MS ? 'short_with_noise' : 'too_short';
};

export const nextNumber = (store: Store, programmeId: string): number =>
  Math.max(
    0,
    ...[...store.episodes.values()]
      .filter((episode) => episode.programme_id === programmeId)
      .map((episode) => episode.number),
  ) + 1;

export const programmeOut = (store: Store, programme: StoredProgramme): ProgrammeOut => ({
  ...programme,
  next_episode_number: nextNumber(store, programme.id),
});

export function summaryOut(store: Store, episode: StoredEpisode) {
  const { programme, slot, total, unknown } = totals(store, episode);
  const { tracks, ...rest } = episode;
  return {
    ...rest,
    programme_title: programme.title,
    updated_at: episode.created_at,
    updated_by: 'editor',
    track_count: tracks.length,
    without_duration: unknown,
    total_ms: total,
    slot_ms: slot,
    fit: fit(total, slot),
  } as const;
}

export function episodeOut(store: Store, episode: StoredEpisode): EpisodeOut {
  const positions = new Map<string, number[]>();
  for (const [index, track] of episode.tracks.entries()) {
    positions.set(track.key, [...(positions.get(track.key) ?? []), index + 1]);
  }
  return {
    ...summaryOut(store, episode),
    can_be_ready: canBeReady(store, episode),
    tracks: episode.tracks.map((track, index) => ({ ...track, position: index + 1 })),
    repeats: [...positions]
      .filter(([, found]) => found.length > 1)
      .map(([key, found]) => ({ key, positions: found })),
    without_duration_positions: episode.tracks.flatMap((track, index) =>
      track.duration_ms === null ? [index + 1] : [],
    ),
  };
}

const programme = (
  id: string,
  fields: Partial<StoredProgramme> & { readonly title: string },
): StoredProgramme => ({
  id,
  slug: `programme-${id.slice(-2)}`,
  description: '',
  color: '#6b9efd',
  cover_id: null,
  duration_minutes: 60,
  start_mode: 'soft',
  version: 1,
  archived_at: null,
  ...fields,
});

const episode = (
  id: string,
  programmeId: string,
  number: number,
  tracks: readonly TrackOut[],
  fields: Partial<StoredEpisode> = {},
): StoredEpisode => ({
  id,
  programme_id: programmeId,
  number,
  title: null,
  description: '',
  cover_id: null,
  status: 'draft',
  version: 1,
  created_at: `2026-11-${String((number % 28) + 1).padStart(2, '0')}T12:00:00Z`,
  tracks,
  ...fields,
});

const fixed = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const WALK = fixed(1);
const MORNING = fixed(2);

const channel = (id: number, title: string, color: ChannelOut['color']): ChannelOut => ({
  id,
  title,
  slug: title.toLowerCase(),
  color,
  crossfade_seconds: 0,
  crossfade: false,
  tags: [],
  sort_order: id,
  version: 1,
  archived_at: null,
});

const window = (start: number, end: number, programmeId: string): WindowIo => ({
  start_minute: start,
  end_minute: end,
  options: [{ programme_id: programmeId, weight: 100, pick: 'random', rest_days: 0 }],
});

/** Programmes that the days are made of: title, colour, minutes, and ready episodes. */
const STATION: readonly (readonly [
  title: string,
  color: string,
  minutes: number,
  episodes: Readonly<Record<number, string | null>>,
])[] = [
  ['Lost house', '#a987fd', 180, { 6: 'Planet uterus', 7: 'Empty rooms' }],
  ['Echo unit', '#6b9efd', 180, { 17: 'Night bus', 18: 'Low tide', 19: 'Harbour lights' }],
  ['Утренний эфир', '#f57717', 180, { 41: 'Среда', 42: 'Повтор' }],
  [
    'Crates',
    '#d19308',
    120,
    { 11: 'Belgrade', 12: 'Riga market', 13: 'Tapes from Omsk', 14: null },
  ],
  ['Tape loops', '#0cb9a6', 60, { 2: null, 3: null, 4: 'Magnetofon' }],
  ['Signals', '#a3a3a3', 15, { 120: null }],
  ['Harbour', '#38bd5a', 45, { 5: 'Yurets' }],
  ['Dub hours', '#38bd5a', 120, { 8: 'Dubplates', 9: 'Echo chamber' }],
  ['Club night', '#f86791', 240, { 26: 'Warehouse', 27: 'Basement' }],
  ['Residents', '#fc6b60', 90, { 4: 'Random selection', 5: 'Closing set' }],
];

const stationId = (index: number): string => fixed(100 + index * 1000);

const stationProgrammes = (): readonly StoredProgramme[] =>
  STATION.map(([title, color, minutes], index) => ({
    ...programme(stationId(index), { title, color, duration_minutes: minutes }),
    slug: `station-${String(index)}`,
    start_mode: ['Signals', 'Club night'].includes(title) ? ('hard' as const) : ('soft' as const),
  }));

const stationEpisodes = (): readonly StoredEpisode[] =>
  STATION.flatMap(([, , minutes, episodes], index) =>
    Object.entries(episodes).map(([number, title]) =>
      episode(
        fixed(100 + index * 1000 + Number(number)),
        stationId(index),
        Number(number),
        tracksFor(minutes, index * 31 + Number(number) * 7),
        { title, status: 'ready', version: 2 },
      ),
    ),
  );

/** A station with a few programmes: a long one with a long episode, a ready one, an archived one. */
export function seed(): Store {
  const known = TRACK_LIST.filter((track) => track.duration_ms !== null);
  return {
    covers: new Map(),
    channels: new Map(
      [channel(1, 'Traumprinz', 'blue'), channel(2, 'Yurets', 'red')].map((item) => [
        item.id,
        item,
      ]),
    ),
    plans: new Map(),
    days: new Map(
      [0, 1, 2, 3, 4, 5, 6].map((weekday) => [
        `1:${String(weekday)}`,
        { version: 1, windows: [window(0, 150, WALK), window(360, 420, MORNING)] },
      ]),
    ),
    programmes: new Map(
      [
        programme(WALK, {
          title: 'Долгая ночная прогулка по спальным районам с остановками у каждого ларька',
          color: '#a987fd',
          duration_minutes: 150,
          description: 'Медленная музыка для тех, кто не спит.',
        }),
        programme(MORNING, {
          title: 'Утренняя гимнастика',
          color: '#f57717',
          start_mode: 'hard',
        }),
        ...stationProgrammes(),
        programme(fixed(3), { title: 'Архивные записи', archived_at: '2026-11-01T00:00:00Z' }),
      ].map((item) => [item.id, item]),
    ),
    episodes: new Map(
      [
        episode(fixed(11), WALK, 1, TRACK_LIST.slice(0, 40), {
          title: 'Выпуск о трамваях, последних поездах и о том, как долго идти домой пешком',
        }),
        episode(fixed(12), MORNING, 1, known.slice(0, 16), { status: 'ready' }),
        ...stationEpisodes(),
      ].map((item) => [item.id, item]),
    ),
  };
}
