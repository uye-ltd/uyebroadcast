import type {
  AiringOut,
  ChannelOut,
  DayOut,
  DayWarningOut,
  HoleOut,
  HoleReason,
  TrackOut,
} from '@/shared/api';

import { uuid } from './schedule-store';
import type { Store, StoredEpisode } from './schedule-store';

const DAY_MINUTES = 1440;
const MINUTE_MS = 60_000;
const NOISE_LIMIT_MS = 5 * MINUTE_MS;

/** A copy of an episode at a time of a day. */
export interface StoredAiring {
  readonly id: string;
  readonly start: number;
  readonly end: number;
  readonly startMode: 'soft' | 'hard';
  readonly programme: { readonly id: string; readonly title: string; readonly slug: string };
  readonly color: string;
  readonly episode: { readonly id: string; readonly number: number; readonly title: string | null };
  /** Version of the episode when it was copied. */
  readonly copied: number;
  readonly manual: boolean;
  readonly tracks: readonly TrackOut[];
}

/** Empty time and why the builder left it so. */
interface BuildHole {
  readonly start: number;
  readonly end: number;
  readonly reason: HoleReason;
}

export interface StoredPlan {
  readonly channelId: number;
  readonly date: string;
  readonly version: number;
  readonly sentVersion: number | null;
  readonly ready: boolean;
  readonly author: string;
  readonly holes: readonly BuildHole[];
  readonly airings: readonly StoredAiring[];
}

const dateOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const dateIn = (days: number): string => dateOf(Date.now() + days * DAY_MINUTES * MINUTE_MS);

/** The first minute of a date at which something may still be changed. */
export function editableFrom(date: string): number {
  const ahead = Math.floor((Date.now() + MINUTE_MS - Date.parse(`${date}T00:00:00Z`)) / MINUTE_MS);
  return ahead < 0 ? 0 : Math.min(ahead + 1, DAY_MINUTES);
}

const totalOf = (tracks: readonly TrackOut[]): number =>
  tracks.reduce((sum, track) => sum + (track.duration_ms ?? 0), 0);

const slotOf = ({ start, end }: StoredAiring): number => (end - start) * MINUTE_MS;

/** What is wrong with the tracks of an airing by themselves. */
function faultOf(airing: StoredAiring): 'no_tracks' | 'unknown_durations' | 'too_short' | null {
  if (airing.tracks.length === 0) {
    return 'no_tracks';
  }
  if (airing.tracks.some((track) => track.duration_ms === null)) {
    return 'unknown_durations';
  }
  return totalOf(airing.tracks) < slotOf(airing) - NOISE_LIMIT_MS ? 'too_short' : null;
}

/** The free time of a day with the reason of the builder, or `removed`. */
function holesOf(plan: Pick<StoredPlan, 'airings' | 'holes'>): readonly BuildHole[] {
  const free = (minute: number): boolean =>
    !plan.airings.some(({ start, end }) => start <= minute && minute < end);
  const points = [
    ...new Set([
      0,
      DAY_MINUTES,
      ...[...plan.airings, ...plan.holes].flatMap(({ start, end }) => [start, end]),
    ]),
  ].toSorted((a, b) => a - b);
  const found: BuildHole[] = [];
  let last: BuildHole | undefined;
  points.slice(0, -1).forEach((start, index) => {
    const end = points[index + 1] ?? DAY_MINUTES;
    const cause = plan.holes.find((hole) => hole.start <= start && start < hole.end);
    if (free(start)) {
      const previous = found.at(-1);
      if (previous?.end === start && last === cause) {
        found[found.length - 1] = { ...previous, end };
      } else {
        found.push({ start, end, reason: cause?.reason ?? 'removed' });
      }
      last = cause;
    }
  });
  return found;
}

const blocks = (hole: BuildHole, first: number): boolean =>
  hole.reason !== 'missed' && hole.end > first;

function isReady(plan: Pick<StoredPlan, 'airings' | 'holes'>, first: number): boolean {
  return (
    plan.airings.some((airing) => faultOf(airing) === null) &&
    !holesOf(plan).some((hole) => blocks(hole, first)) &&
    plan.airings.every((airing) => faultOf(airing) === null || airing.start < first)
  );
}

/** Stores a day; a ready one is sent at once. */
export function savePlan(
  store: Store,
  plan: Omit<StoredPlan, 'ready' | 'sentVersion'> & { readonly sentVersion?: number | null },
): StoredPlan {
  const ready = isReady(plan, editableFrom(plan.date));
  const next: StoredPlan = {
    ...plan,
    airings: plan.airings.toSorted((a, b) => a.start - b.start),
    ready,
    sentVersion: ready ? plan.version : (plan.sentVersion ?? null),
  };
  store.plans.set(`${String(plan.channelId)}:${plan.date}`, next);
  return next;
}

/** Copies an episode to a time. */
export function copyOf(
  store: Store,
  episode: StoredEpisode,
  span: { readonly start: number; readonly end: number },
  manual: boolean,
): StoredAiring {
  const programme = store.programmes.get(episode.programme_id);
  if (programme === undefined) {
    throw new Error('A mock episode has no programme');
  }
  return {
    id: uuid(),
    ...span,
    startMode: programme.start_mode,
    programme: { id: programme.id, title: programme.title, slug: programme.slug },
    color: programme.color,
    episode: { id: episode.id, number: episode.number, title: episode.title },
    copied: episode.version,
    manual,
    tracks: episode.tracks,
  };
}

const readyEpisodes = (store: Store, programmeId: string): readonly StoredEpisode[] =>
  [...store.episodes.values()].filter(
    (episode) => episode.programme_id === programmeId && episode.status === 'ready',
  );

const weekdayOf = (date: string): number => (new Date(date).getUTCDay() + 6) % 7;

/** The rules of a date in time order: its own, or those of its weekday. */
function windowsOf(store: Store, channelId: number, date: string) {
  const rules =
    store.days.get(`${String(channelId)}:${date}`) ??
    store.days.get(`${String(channelId)}:${String(weekdayOf(date))}`);
  return (rules?.windows ?? []).toSorted((a, b) => a.start_minute - b.start_minute);
}

/** Fills a day by the rules around what is kept: the first ready programme of each window. */
export function draw(
  store: Store,
  channelId: number,
  date: string,
  kept: readonly StoredAiring[],
): Pick<StoredPlan, 'airings' | 'holes'> {
  const first = editableFrom(date);
  const airings = [...kept];
  const holes: BuildHole[] = [];
  let covered = 0;
  const windows = windowsOf(store, channelId, date);
  for (const { start_minute: start, end_minute: end, options } of windows) {
    if (start > covered) {
      holes.push({ start: covered, end: start, reason: 'uncovered' });
    }
    covered = end;
    if (kept.some((airing) => airing.start < end && start < airing.end)) {
      continue;
    }
    const [episode] = options.flatMap(({ programme_id }) => readyEpisodes(store, programme_id));
    if (start >= first && episode !== undefined) {
      airings.push(copyOf(store, episode, { start, end }, false));
    } else {
      holes.push({ start, end, reason: start < first ? 'missed' : 'no_episode' });
    }
  }
  if (covered < DAY_MINUTES) {
    holes.push({ start: covered, end: DAY_MINUTES, reason: 'uncovered' });
  }
  return { airings, holes };
}

const effectiveOf = (airing: StoredAiring, channel: ChannelOut): number =>
  Math.max(
    totalOf(airing.tracks) -
      Math.max(airing.tracks.length - 1, 0) * channel.crossfade_seconds * 1000,
    0,
  );

function fitOf(effective: number, slot: number): AiringOut['fit'] {
  if (effective >= slot) {
    return 'ok';
  }
  return effective >= slot - NOISE_LIMIT_MS ? 'short_with_noise' : 'too_short';
}

/** An airing as the server shows it. */
export function airingOut(store: Store, plan: StoredPlan, airing: StoredAiring): AiringOut {
  const channel = store.channels.get(plan.channelId);
  if (channel === undefined) {
    throw new Error('A mock day has no channel');
  }
  const effective = effectiveOf(airing, channel);
  const episode = store.episodes.get(airing.episode.id);
  return {
    id: airing.id,
    start_minute: airing.start,
    end_minute: airing.end,
    start_mode: airing.startMode,
    programme_id: store.programmes.has(airing.programme.id) ? airing.programme.id : null,
    programme_title: airing.programme.title,
    programme_slug: airing.programme.slug,
    color: airing.color,
    cover_id: null,
    episode_id: episode?.id ?? null,
    episode_number: airing.episode.number,
    episode_title: airing.episode.title,
    manual: airing.manual,
    locked: airing.start < editableFrom(plan.date),
    outdated: episode !== undefined && episode.version !== airing.copied,
    track_count: airing.tracks.length,
    slot_ms: slotOf(airing),
    total_ms: totalOf(airing.tracks),
    effective_ms: effective,
    fit: fitOf(effective, slotOf(airing)),
  };
}

function warningsOf(airings: readonly StoredAiring[], shown: readonly AiringOut[]) {
  return airings.flatMap((airing, index): DayWarningOut[] => {
    const out = shown[index];
    const code =
      faultOf(airing) ?? (out?.fit === 'too_short' ? ('short_with_crossfade' as const) : null);
    return code === null
      ? []
      : [
          {
            code,
            airing_id: airing.id,
            start_minute: airing.start,
            blocking: code !== 'short_with_crossfade' && out?.locked === false,
          },
        ];
  });
}

/** A day as the server shows it. */
export function dayOut(store: Store, plan: StoredPlan): DayOut {
  const first = editableFrom(plan.date);
  const airings = plan.airings.map((airing) => airingOut(store, plan, airing));
  return {
    channel_id: plan.channelId,
    date: plan.date,
    status: plan.ready ? 'ready' : 'incomplete',
    version: plan.version,
    sent_version: plan.sentVersion,
    seed: plan.version,
    built_at: `${plan.date}T00:00:00Z`,
    updated_at: `${plan.date}T00:00:00Z`,
    updated_by: plan.author,
    editable_from: first,
    airings,
    holes: holesOf(plan).map((hole): HoleOut => ({
      start_minute: hole.start,
      end_minute: hole.end,
      reason: hole.reason,
      blocking: blocks(hole, first),
    })),
    warnings: warningsOf(plan.airings, airings),
  };
}
