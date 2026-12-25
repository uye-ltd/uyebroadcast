import { formatTimeOfDay, MINUTES_IN_DAY } from './format';

/** A part of a day in minutes from midnight; `end` is not part of it. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** Whether two spans share a minute. */
export const spansOverlap = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;

/** The parts of a day that no span covers. */
export function gapsOf(spans: readonly Span[]): readonly Span[] {
  const found: Span[] = [];
  let covered = 0;
  for (const { start, end } of spans.toSorted((a, b) => a.start - b.start)) {
    if (start > covered) {
      found.push({ start: covered, end: start });
    }
    covered = Math.max(covered, end);
  }
  if (covered < MINUTES_IN_DAY) {
    found.push({ start: covered, end: MINUTES_IN_DAY });
  }
  return found;
}

/** Formats a span as `06:00–07:30`. */
export const formatSpan = ({ start, end }: Span): string =>
  `${formatTimeOfDay(start)}–${formatTimeOfDay(end)}`;

/** Formats a number of minutes as `45 min`, `2 h`, or `2 h 30 min`. */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${String(rest)} min`;
  }
  return rest === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(rest)} min`;
}
