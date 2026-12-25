import { describe, expect, it } from 'vitest';

import { formatDuration, formatTimeOfDay, parseTimeOfDay } from '@/shared/lib/time/format';

describe('parseTimeOfDay', () => {
  it.each([
    ['9', 540],
    ['930', 570],
    ['0930', 570],
    [' 9:30 ', 570],
    ['21.05', 1265],
    ['24:00', 1440],
  ])('reads %j', (text, minutes) => {
    expect(parseTimeOfDay(text)).toBe(minutes);
  });

  it.each(['', 'noon', '9:3', '12:60', '24:01', '25'])('refuses %j', (text) => {
    expect(parseTimeOfDay(text)).toBeNull();
  });
});

describe('formatTimeOfDay', () => {
  it.each([
    [0, '00:00'],
    [570, '09:30'],
    [1440, '24:00'],
  ])('formats %d', (minutes, text) => {
    expect(formatTimeOfDay(minutes)).toBe(text);
  });
});

describe('formatDuration', () => {
  it.each([
    [401_000, '6:41'],
    [59_600, '1:00'],
    [3_600_000, '1:00:00'],
    [-168_000, '2:48'],
  ])('formats %d ms', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});
