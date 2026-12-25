import { MINUTES_IN_DAY, spansOverlap } from '@/shared/lib/time';

import type { DayId, DayRules, RuleWindow } from './rule';

/** Whether two windows are the same: the same time and the same programmes. */
function sameWindow(a: RuleWindow, b: RuleWindow): boolean {
  const text = (window: RuleWindow): string =>
    JSON.stringify([
      window.start,
      window.end,
      window.options
        .map(({ programmeId, weight, pick, restDays }) =>
          [programmeId, weight, pick, restDays].join(' '),
        )
        .toSorted(),
    ]);
  return text(a) === text(b);
}

export const holds = (rules: DayRules, window: RuleWindow): boolean =>
  rules.windows.some((other) => sameWindow(other, window));

/** New windows of a day. */
export interface DayChange {
  readonly day: DayId;
  readonly version: number;
  readonly windows: readonly RuleWindow[];
}

export interface Clash {
  readonly day: DayId;
  readonly window: RuleWindow;
}

export interface Plan {
  /** Only the days whose windows differ. */
  readonly changes: readonly DayChange[];
  readonly clashes: readonly Clash[];
}

const byStart = (windows: readonly RuleWindow[]): readonly RuleWindow[] =>
  windows.toSorted((a, b) => a.start - b.start);

const changeOf = (rules: DayRules, windows: readonly RuleWindow[]): readonly DayChange[] => {
  const unchanged =
    windows.length === rules.windows.length && windows.every((window) => holds(rules, window));
  return unchanged ? [] : [{ day: rules.day, version: rules.version, windows: byStart(windows) }];
};

/**
 * Replaces `original` (absent for a new window) by `next` on the `targets`; `next` null deletes it.
 * Days that are not targets keep what they have. Repeating a plan after a partial save is safe.
 */
export function planWindow(
  days: readonly DayRules[],
  targets: readonly DayId[],
  original: RuleWindow | null,
  next: RuleWindow | null,
): Plan {
  const changes: DayChange[] = [];
  const clashes: Clash[] = [];
  for (const rules of days.filter(({ day }) => targets.includes(day))) {
    const rest = rules.windows.filter(
      (window) =>
        !(original !== null && sameWindow(window, original)) &&
        !(next !== null && sameWindow(window, next)),
    );
    const clash = next === null ? undefined : rest.find((window) => spansOverlap(window, next));
    if (clash === undefined) {
      changes.push(...changeOf(rules, next === null ? rest : [...rest, next]));
    } else {
      clashes.push({ day: rules.day, window: clash });
    }
  }
  return { changes, clashes };
}

/** Copies of `window` back to back after it, up to `limit`, until the next window or midnight. */
function copiesAfter(rules: DayRules, window: RuleWindow, limit: number): readonly RuleWindow[] {
  const length = window.end - window.start;
  const copies: RuleWindow[] = [];
  for (let start = window.end; copies.length < limit; start += length) {
    const copy = { ...window, start, end: start + length };
    if (copy.end > MINUTES_IN_DAY || rules.windows.some((other) => spansOverlap(other, copy))) {
      break;
    }
    copies.push(copy);
  }
  return copies;
}

/** Fills the time after `window` on the targets that hold it; `limit` 1 duplicates it. */
export function planRepeat(
  days: readonly DayRules[],
  targets: readonly DayId[],
  window: RuleWindow,
  limit: number,
): readonly DayChange[] {
  return days
    .filter((rules) => targets.includes(rules.day) && holds(rules, window))
    .flatMap((rules) => changeOf(rules, [...rules.windows, ...copiesAfter(rules, window, limit)]));
}
