import { editableFrom } from '@/entities/day';
import type { Airing, Day } from '@/entities/day';
import { gapsOf, spansOverlap } from '@/shared/lib/time';
import type { Span } from '@/shared/lib/time';

/** What putting an airing at a time does to the rest of the day. */
export interface Placement {
  /** Airings in the way. */
  readonly displaced: readonly Airing[];
  /** Time that was filled and would be empty. */
  readonly emptied: readonly Span[];
  /** Why the time is impossible, in words. */
  readonly problem: string | null;
}

const without = (day: Day, ids: readonly string[]): readonly Airing[] =>
  day.airings.filter(({ id }) => !ids.includes(id));

/** The parts of `gaps` that had something before. */
const newGaps = (before: readonly Span[], after: readonly Span[]): readonly Span[] =>
  gapsOf(after).flatMap((gap) =>
    before
      .filter((span) => spansOverlap(span, gap))
      .map(({ start, end }) => ({
        start: Math.max(start, gap.start),
        end: Math.min(end, gap.end),
      })),
  );

function problemOf(span: Span, displaced: readonly Airing[], minute: number): string | null {
  const first = editableFrom(minute);
  if (span.end <= span.start) {
    return 'It has to end after it starts, before 24:00.';
  }
  if (span.start < first) {
    return 'That time has passed or begins within a minute. Choose a later start.';
  }
  return displaced.some(({ start }) => start < first)
    ? 'What is on the air now is in the way. Choose a later start.'
    : null;
}

/** Looks at a time for a new airing, or for the one with `movedId`. */
export function placementOf(
  day: Day,
  span: Span,
  minute: number,
  movedId: string | null = null,
): Placement {
  const others = without(day, movedId === null ? [] : [movedId]);
  const displaced =
    span.end > span.start ? others.filter((other) => spansOverlap(other, span)) : [];
  const kept = without(day, [
    ...displaced.map(({ id }) => id),
    ...(movedId === null ? [] : [movedId]),
  ]);
  return {
    displaced,
    emptied: newGaps(day.airings, [...kept, span]),
    problem: problemOf(span, displaced, minute),
  };
}

/** The new times of two airings that change places, as the server counts them. */
export function swapTimes(a: Airing, b: Airing): readonly [Span, Span] {
  const [early, late] = a.start < b.start ? [a, b] : [b, a];
  const first = { start: early.start, end: early.start + late.end - late.start };
  const last = { start: late.end - (early.end - early.start), end: late.end };
  return early === a ? [last, first] : [first, last];
}
