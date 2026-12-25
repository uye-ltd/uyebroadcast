import { describe, expect, it } from 'vitest';

import { blockersOf, dayStateOf, editableFrom, minuteAt, phaseOf } from '@/entities/day';
import { airingOf, dayOf } from '@tests/support/day';

const hole = (start: number, end: number, blocking = true) =>
  ({ start, end, reason: 'removed', blocking }) as const;

describe('minuteAt', () => {
  it('counts whole minutes from the midnight of the date', () => {
    expect(minuteAt('2026-12-25', Date.parse('2026-12-25T14:20:59Z'))).toBe(860);
    expect(minuteAt('2026-12-26', Date.parse('2026-12-25T23:59:30Z'))).toBe(-1);
    expect(minuteAt('2026-12-24', Date.parse('2026-12-25T00:00:00Z'))).toBe(1440);
  });
});

describe('phaseOf', () => {
  it.each([
    [898, 'coming'],
    [899, 'locked'],
    [900, 'live'],
    [959, 'live'],
    [960, 'past'],
  ])('at minute %i an airing of 15:00 is %s', (minute, phase) => {
    expect(phaseOf({ start: 900, end: 960 }, minute)).toBe(phase);
  });
});

describe('editableFrom', () => {
  it.each([
    [-2, 0],
    [-1, 1],
    [860, 862],
    [1439, 1440],
    [3000, 1440],
  ])('at minute %i the first free minute is %i', (minute, first) => {
    expect(editableFrom(minute)).toBe(first);
  });

  it('agrees with the lock of an airing', () => {
    for (const minute of [-3, -2, -1, 0, 500]) {
      const start = editableFrom(minute);
      expect(phaseOf({ start, end: start + 60 }, minute)).toBe('coming');
    }
  });
});

describe('blockersOf', () => {
  const day = dayOf([airingOf('early', 0), airingOf('late', 600)], {
    ready: false,
    holes: [hole(60, 120), hole(700, 760), hole(800, 900, false)],
    warnings: [
      { code: 'too_short', airingId: 'early', blocking: true },
      { code: 'no_tracks', airingId: 'late', blocking: true },
      { code: 'short_with_crossfade', airingId: 'late', blocking: false },
      { code: 'no_tracks', airingId: 'unknown', blocking: true },
    ],
  });

  it('drops what has passed and what does not matter', () => {
    const { holes, warnings } = blockersOf(day, 300);
    expect(holes.map(({ start }) => start)).toEqual([700]);
    expect(warnings).toEqual([{ code: 'no_tracks', airing: day.airings[1] }]);
  });
});

describe('dayStateOf', () => {
  const airings = [airingOf('a', 600)];
  const broken = dayOf(airings, { ready: false, sentVersion: null, holes: [hole(0, 600)] });

  it.each([
    ['no day', null, 0, 'unbuilt'],
    ['a sent day', dayOf(airings), 0, 'sent'],
    ['a day with a newer version', dayOf(airings, { sentVersion: 2 }), 0, 'unsent'],
    ['a day with a hole', broken, 0, 'broken'],
    ['a day whose hole has passed', broken, 700, 'unsent'],
    ['a day without airings', dayOf([], { ready: false }), 0, 'broken'],
    ['a day that is over', broken, 1440, 'over'],
  ])('tells the state of %s', (_name, day, minute, state) => {
    expect(dayStateOf(day, minute)).toBe(state);
  });
});
