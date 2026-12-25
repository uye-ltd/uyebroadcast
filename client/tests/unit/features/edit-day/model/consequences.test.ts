import { describe, expect, it } from 'vitest';

import { placementOf, swapTimes } from '@/features/edit-day/model/consequences';
import { airingOf, dayOf } from '@tests/support/day';

const day = dayOf([airingOf('a', 600), airingOf('b', 660), airingOf('c', 720)]);

describe('placementOf', () => {
  it('names what a new airing displaces and the time that empties', () => {
    const placement = placementOf(day, { start: 630, end: 690 }, 0);
    expect(placement.displaced.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(placement.emptied).toEqual([
      { start: 600, end: 630 },
      { start: 690, end: 720 },
    ]);
    expect(placement.problem).toBeNull();
  });

  it('finds nothing wrong with free time', () => {
    expect(placementOf(day, { start: 780, end: 840 }, 0)).toEqual({
      displaced: [],
      emptied: [],
      problem: null,
    });
  });

  it('does not count the moved airing itself', () => {
    const placement = placementOf(day, { start: 610, end: 660 }, 0, 'a');
    expect(placement.displaced).toEqual([]);
    expect(placement.emptied).toEqual([{ start: 600, end: 610 }]);
  });

  it.each([
    [{ start: 700, end: 700 }, 0, /end after it starts/],
    [{ start: 500, end: 560 }, 520, /has passed/],
    [{ start: 640, end: 700 }, 620, /on the air now/],
  ])('refuses %o at minute %i', (span, minute, problem) => {
    expect(placementOf(day, span, minute).problem).toMatch(problem);
  });
});

describe('swapTimes', () => {
  it('exchanges airings of different lengths inside the time of both', () => {
    const short = airingOf('short', 600);
    const long = airingOf('long', 660, { end: 780 });
    expect(swapTimes(short, long)).toEqual([
      { start: 720, end: 780 },
      { start: 600, end: 720 },
    ]);
    expect(swapTimes(long, short)).toEqual([
      { start: 600, end: 720 },
      { start: 720, end: 780 },
    ]);
  });
});
