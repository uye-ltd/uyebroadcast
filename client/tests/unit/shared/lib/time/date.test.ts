import { describe, expect, it } from 'vitest';

import {
  addDays,
  addMonths,
  dateOf,
  daysBetween,
  formatDate,
  formatMonth,
  formatShortDate,
  isDate,
  lastDayOf,
  midnightOf,
  monthOf,
  weekdayOf,
} from '@/shared/lib/time';

describe('dates', () => {
  it('counts days over the end of a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });

  it('takes the date of a moment in UTC', () => {
    expect(dateOf(midnightOf('2026-12-25'))).toBe('2026-12-25');
    expect(dateOf(midnightOf('2026-12-25') - 1)).toBe('2026-12-24');
  });

  it.each([
    ['2026-02-28', true],
    ['2026-02-30', false],
    ['2026-13-01', false],
    ['today', false],
    ['', false],
  ])('tells whether %s is a date', (text, expected) => {
    expect(isDate(text)).toBe(expected);
  });

  it('writes a date in words', () => {
    expect(formatDate('2026-12-25')).toBe('Friday 25 December');
    expect(formatShortDate('2026-12-25')).toBe('Fri 25 Dec');
  });
});

describe('months', () => {
  it('moves over years and knows the last day and the weekday', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(lastDayOf('2028-02')).toBe('2028-02-29');
    expect(monthOf('2026-12-25')).toBe('2026-12');
    expect(formatMonth('2026-12')).toBe('December 2026');
    expect(weekdayOf('2026-12-28')).toBe(0);
  });
});
