import type { Span } from '@/shared/lib/time';

export type PickMode = 'random' | 'in_order' | 'newest';

/** A programme that may air in a window. */
export interface WindowOption {
  readonly programmeId: string;
  /** The chance of the programme, in percent of its window. */
  readonly weight: number;
  readonly pick: PickMode;
  /** An episode does not repeat within this many days. */
  readonly restDays: number;
}

/** A part of a day that one airing fills. */
export interface RuleWindow extends Span {
  readonly options: readonly WindowOption[];
}

/** A weekday of the template (0 is Monday) or a special date (`YYYY-MM-DD`). */
export type DayId = number | string;

export type RuleWarningCode = 'programme_archived' | 'no_ready_episodes';

export interface RuleWarning {
  readonly code: RuleWarningCode;
  readonly programmeId: string;
  readonly start: number;
}

/** The rules of one day, saved as a whole. */
export interface DayRules {
  readonly day: DayId;
  readonly version: number;
  readonly windows: readonly RuleWindow[];
  /** What no window covers; the day does not go on air while there is any. */
  readonly gaps: readonly Span[];
  readonly warnings: readonly RuleWarning[];
}

export interface ChannelRules {
  /** Seven days from Monday. */
  readonly weekdays: readonly DayRules[];
  readonly dates: readonly DayRules[];
}

export const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const DATE_NAME = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** `Monday`, or `Thu, 31 Dec 2026` for a special date. */
export const dayName = (day: DayId): string =>
  typeof day === 'number' ? (WEEKDAY_NAMES[day] ?? '') : DATE_NAME.format(new Date(day));

/** `Mon`, or the name of a special date. */
export const shortDayName = (day: DayId): string =>
  typeof day === 'number' ? dayName(day).slice(0, 3) : dayName(day);
