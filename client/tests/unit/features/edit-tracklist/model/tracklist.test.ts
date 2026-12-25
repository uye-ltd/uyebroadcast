import { describe, expect, it } from 'vitest';

import type { Track } from '@/entities/track';
import { appendTracks, moveItem, repeatsOf } from '@/features/edit-tracklist/model/tracklist';
import { dropPosition } from '@/features/edit-tracklist/model/use-drag-and-drop';

const track = (key: string): Track => ({
  key,
  title: key,
  artists: [],
  durationMs: null,
  releaseTitle: null,
  year: null,
  label: null,
  coverUrl: null,
  playable: false,
});

describe('tracklist', () => {
  it('gives repeats their own IDs and names the first place', () => {
    const items = appendTracks(appendTracks([], [track('a'), track('b')]), [track('a')]);

    expect(items.map((item) => item.id)).toEqual(['a#1', 'b#1', 'a#2']);
    expect(repeatsOf(items)).toEqual([null, null, 1]);
  });

  it('moves an item and ignores places outside the list', () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveItem([1, 2, 3], 0, 3)).toEqual([1, 2, 3]);
    expect(moveItem([1, 2, 3], 5, 0)).toEqual([1, 2, 3]);
  });

  it.each([
    [0, 2, 'bottom', 2],
    [0, 2, 'top', 1],
    [3, 1, 'top', 1],
    [3, 1, 'bottom', 2],
  ] as const)('drops %i on row %i at the %s edge into %i', (from, over, edge, to) => {
    expect(dropPosition(from, over, edge)).toBe(to);
  });
});
