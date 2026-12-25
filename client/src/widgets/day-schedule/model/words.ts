import { blockersOf, dayStateOf, episodeName } from '@/entities/day';
import type {
  Airing,
  ChannelDay,
  DateSchedule,
  Day,
  DayWarningCode,
  Hole,
  HoleReason,
  Phase,
} from '@/entities/day';
import { formatSpan, formatTimeOfDay } from '@/shared/lib/time';

export const HOLE_REASONS: Record<HoleReason, string> = {
  uncovered: 'no window in the rules',
  no_episode: 'no ready episode',
  missed: 'had begun when the day was built',
  removed: 'left empty by an edit',
};

export const WARNINGS: Record<DayWarningCode, string> = {
  no_tracks: 'no tracks',
  unknown_durations: 'tracks without a duration',
  too_short: 'tracks more than 5 minutes short',
  short_with_crossfade: 'more than 5 minutes of noise because of the crossfades',
};

const count = (amount: number, one: string, many: string): string =>
  `${String(amount)} ${amount === 1 ? one : many}`;

/** What keeps a channel off the air on a date, in a few words; `null` if nothing does. */
export function trouble({ day }: ChannelDay, minute: number): string | null {
  if (day === null) {
    return 'not built yet';
  }
  const state = dayStateOf(day, minute);
  if (state !== 'broken') {
    return state === 'unsent' ? 'not sent yet' : null;
  }
  const { holes, warnings } = blockersOf(day, minute);
  return [
    ...(holes.length > 0 ? [count(holes.length, 'hole', 'holes')] : []),
    ...(warnings.length > 0
      ? [count(warnings.length, 'airing with bad tracks', 'airings with bad tracks')]
      : []),
    ...(holes.length + warnings.length === 0 ? ['nothing planned'] : []),
  ].join(' and ');
}

/** What the radio does while a day is not ready. */
export const meanwhile = (day: Day): string =>
  day.sentVersion === null
    ? 'Until this is fixed, the radio plays its rotation.'
    : 'Until this is fixed, the radio keeps the last complete version.';

const PHASES: Record<Phase, string | null> = {
  past: 'over',
  live: 'on now',
  locked: 'too late to change',
  coming: null,
};

/** Everything a block says, in one line. */
export function blockName(airing: Airing, phase: Phase, problem: string | null): string {
  return [
    `${formatSpan(airing)} ${airing.programmeTitle}`,
    episodeName(airing),
    airing.startMode === 'hard' ? 'hard start' : null,
    PHASES[phase],
    problem,
    airing.manual ? 'changed by hand' : null,
    airing.outdated ? 'the episode has changed since' : null,
  ]
    .filter((part) => part !== null)
    .join(', ');
}

export const holeName = (hole: Hole): string =>
  `${formatSpan(hole)}, empty, ${HOLE_REASONS[hole.reason]}`;

/** What is planned for a minute, and what follows. */
export function nowAndNext(day: Day, minute: number) {
  return {
    now: day.airings.find(({ start, end }) => start <= minute && minute < end),
    next: day.airings.find(({ start }) => start > minute),
  };
}

/** Where on a date an episode airs already, in words. */
export function airsAt(schedule: DateSchedule, episodeId: string): string | null {
  const places = schedule.channels.flatMap(({ channel, day }) =>
    (day?.airings ?? [])
      .filter((airing) => airing.episodeId === episodeId)
      .map(({ start }) => `${formatTimeOfDay(start)} on ${channel.title}`),
  );
  return places.length === 0 ? null : `Already airs this day at ${places.join(', ')}`;
}
