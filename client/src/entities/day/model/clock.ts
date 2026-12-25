import { midnightOf, MINUTES_IN_DAY } from '@/shared/lib/time';
import type { Span } from '@/shared/lib/time';

import type { Day } from './day';

/** The radio prepares the next track ahead of time, so an airing locks before it starts. */
const LOCK_MINUTES = 1;

/** Days are built from today up to this many days ahead. */
export const MAX_DAYS_AHEAD = 14;

/** The minute of a date that a moment falls into; outside of 0 to 1439 on other dates. */
export const minuteAt = (date: string, nowMs: number): number =>
  Math.floor((nowMs - midnightOf(date)) / 60_000);

export type Phase = 'past' | 'live' | 'locked' | 'coming';

/** Where an airing is in time; only a `coming` one can be changed. */
export function phaseOf({ start, end }: Span, minute: number): Phase {
  if (end <= minute) {
    return 'past';
  }
  if (start <= minute) {
    return 'live';
  }
  return start - minute <= LOCK_MINUTES ? 'locked' : 'coming';
}

/** The first minute at which something may still be changed, counted as the server does. */
export function editableFrom(minute: number): number {
  const ahead = minute + LOCK_MINUTES;
  return ahead < 0 ? 0 : Math.min(ahead + 1, MINUTES_IN_DAY);
}

/** What keeps a day off the air and can still be fixed. */
export function blockersOf(day: Day, minute: number) {
  const first = editableFrom(minute);
  const holes = day.holes.filter(({ blocking, end }) => blocking && end > first);
  const warnings = day.warnings.flatMap(({ blocking, airingId, code }) => {
    const airing = day.airings.find(({ id }) => id === airingId);
    return blocking && airing !== undefined && airing.start >= first ? [{ code, airing }] : [];
  });
  return { holes, warnings };
}

/**
 * `over`: the date has passed. `broken`: something keeps the day off the air. `unsent`: nothing does,
 * but the radio does not have this version. `sent`: the radio has it.
 */
export type DayState = 'unbuilt' | 'over' | 'broken' | 'unsent' | 'sent';

export function dayStateOf(day: Day | null, minute: number): DayState {
  if (day === null) {
    return 'unbuilt';
  }
  if (minute >= MINUTES_IN_DAY) {
    return 'over';
  }
  if (day.ready) {
    return day.sentVersion === day.version ? 'sent' : 'unsent';
  }
  const { holes, warnings } = blockersOf(day, minute);
  return holes.length + warnings.length > 0 || day.airings.length === 0 ? 'broken' : 'unsent';
}
