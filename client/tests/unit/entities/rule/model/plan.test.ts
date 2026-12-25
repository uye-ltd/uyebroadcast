import { describe, expect, it } from 'vitest';

import { dayName, planRepeat, planWindow, shortDayName } from '@/entities/rule';
import type { DayRules, RuleWindow } from '@/entities/rule';

const window = (start: number, end: number, programmeId = 'a'): RuleWindow => ({
  start,
  end,
  options: [{ programmeId, weight: 100, pick: 'random', restDays: 0 }],
});

const day = (number: number, ...windows: RuleWindow[]): DayRules => ({
  day: number,
  version: 3,
  windows,
  gaps: [],
  warnings: [],
});

describe('planning a change', () => {
  const morning = window(360, 420);
  const later = window(420, 480, 'b');

  it('replaces a window on the chosen days only', () => {
    const next = window(480, 540);
    const plan = planWindow([day(0, morning), day(1, morning)], [0], morning, next);

    expect(plan).toEqual({ changes: [{ day: 0, version: 3, windows: [next] }], clashes: [] });
  });

  it('adds to a day that did not have it, and reports an overlap', () => {
    const next = window(390, 450);
    const plan = planWindow([day(0, morning), day(1), day(2, later)], [0, 1, 2], morning, next);

    expect(plan.changes.map((change) => change.day)).toEqual([0, 1]);
    expect(plan.clashes).toEqual([{ day: 2, window: later }]);
  });

  it('leaves alone a day that is already as wanted, so a plan can be repeated', () => {
    const next = window(480, 540);
    const plan = planWindow([day(0, next), day(1, morning)], [0, 1], morning, next);

    expect(plan.changes.map((change) => change.day)).toEqual([1]);
  });

  it('deletes', () => {
    const plan = planWindow([day(0, morning, later)], [0], morning, null);

    expect(plan.changes[0]?.windows).toEqual([later]);
  });

  it('duplicates once and repeats up to the next window or midnight', () => {
    const far = window(600, 660, 'b');

    expect(planRepeat([day(0, morning, far)], [0], morning, 1)[0]?.windows).toHaveLength(3);
    expect(
      planRepeat([day(0, morning, far)], [0], morning, Number.POSITIVE_INFINITY)[0]?.windows.map(
        ({ start }) => start,
      ),
    ).toEqual([360, 420, 480, 540, 600]);
    const night = window(1320, 1380);
    expect(planRepeat([day(0, night)], [0], night, 9)[0]?.windows.at(-1)?.end).toBe(1440);
    expect(planRepeat([day(0, morning, later)], [0], morning, 1)).toEqual([]);
    expect(planRepeat([day(1, later)], [1], morning, 1)).toEqual([]);
  });

  it('names days', () => {
    expect([dayName(0), shortDayName(6)]).toEqual(['Monday', 'Sun']);
    expect(dayName('2026-12-31')).toBe('Thu, 31 Dec 2026');
  });
});
