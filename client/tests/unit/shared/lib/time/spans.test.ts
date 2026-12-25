import { describe, expect, it } from 'vitest';

import { formatMinutes, formatSpan, gapsOf, spansOverlap } from '@/shared/lib/time';

describe('spans of a day', () => {
  it('finds what is not covered', () => {
    expect(gapsOf([])).toEqual([{ start: 0, end: 1440 }]);
    expect(
      gapsOf([
        { start: 720, end: 1440 },
        { start: 0, end: 60 },
      ]),
    ).toEqual([{ start: 60, end: 720 }]);
    expect(gapsOf([{ start: 0, end: 1440 }])).toEqual([]);
  });

  it('treats neighbours as separate', () => {
    expect(spansOverlap({ start: 0, end: 60 }, { start: 60, end: 90 })).toBe(false);
    expect(spansOverlap({ start: 0, end: 61 }, { start: 60, end: 90 })).toBe(true);
  });

  it('writes spans and lengths', () => {
    expect(formatSpan({ start: 360, end: 1440 })).toBe('06:00–24:00');
    expect([45, 120, 150].map((minutes) => formatMinutes(minutes))).toEqual([
      '45 min',
      '2 h',
      '2 h 30 min',
    ]);
  });
});
