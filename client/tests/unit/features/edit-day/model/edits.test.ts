import { describe, expect, it } from 'vitest';

import type { Programme } from '@/entities/programme';
import { describeEdit, inverseOf } from '@/features/edit-day';
import type { DayEdit } from '@/features/edit-day';
import { airingOf, dayOf } from '@tests/support/day';

const programme = { id: 'p1', archived: false, startMode: 'soft' } as Programme;
const a = airingOf('a', 600);
const b = airingOf('b', 660, { programmeTitle: 'Echo unit', episodeTitle: 'Low tide' });
const before = dayOf([a, b]);

const undo = (edit: DayEdit, day = before, after = before, programmes = [programme]) =>
  inverseOf(edit, day, after, programmes);

describe('inverseOf', () => {
  it('takes a swap back with the same swap', () => {
    const edit = { type: 'swap', airingId: 'a', withId: 'b' } as const;
    expect(undo(edit)).toEqual(edit);
  });

  it('puts the time and the tracks back', () => {
    const slot = { start: 900, end: 960, startMode: 'hard' } as const;
    expect(undo({ type: 'move', airingId: 'a', slot })).toEqual({
      type: 'move',
      airingId: 'a',
      slot: { start: 600, end: 660, startMode: 'soft' },
    });
    expect(undo({ type: 'tracks', airingId: 'a', keys: ['x'], previous: ['y'] })).toMatchObject({
      keys: ['y'],
      previous: ['x'],
    });
    expect(undo({ type: 'move', airingId: 'gone', slot })).toBeNull();
  });

  it('takes out an added airing unless others were deleted for it', () => {
    const airing = { episodeId: 'e', start: 720, end: 780, replaces: [] };
    const after = dayOf([a, b, airingOf('new', 720)]);
    expect(undo({ type: 'insert', airing }, before, after)).toEqual({
      type: 'remove',
      airingId: 'new',
    });
    expect(undo({ type: 'insert', airing: { ...airing, replaces: ['x'] } }, before, after)).toBe(
      null,
    );
  });

  it('restores a deleted or replaced copy that was never changed', () => {
    expect(undo({ type: 'remove', airingId: 'a' })).toEqual({
      type: 'insert',
      airing: { episodeId: 'episode-a', start: 600, end: 660, replaces: [] },
    });
    expect(undo({ type: 'episode', airingId: 'a', episodeId: 'other' })).toEqual({
      type: 'episode',
      airingId: 'a',
      episodeId: 'episode-a',
    });
  });

  it.each([
    ['changed by hand', { manual: true }],
    ['outdated', { outdated: true }],
    ['of a deleted episode', { episodeId: null }],
    ['with another start mode', { startMode: 'hard' }],
    ['of an unknown programme', { programmeId: 'p2' }],
  ] as const)('does not promise to restore an airing %s', (_name, changes) => {
    const day = dayOf([airingOf('a', 600, changes)]);
    expect(undo({ type: 'remove', airingId: 'a' }, day)).toBeNull();
  });

  it('has no way back from a refresh, a rebuild, or an archived programme', () => {
    expect(undo({ type: 'refresh', airingId: 'a' })).toBeNull();
    expect(undo({ type: 'rebuild', keepManual: true })).toBeNull();
    expect(
      undo({ type: 'remove', airingId: 'a' }, before, before, [{ ...programme, archived: true }]),
    ).toBeNull();
    expect(undo({ type: 'remove', airingId: 'gone' })).toBeNull();
  });
});

describe('describeEdit', () => {
  const after = dayOf([a, b, airingOf('new', 720)]);
  it.each<[DayEdit, string]>([
    [{ type: 'rebuild', keepManual: true }, 'Rebuilt the day'],
    [
      { type: 'insert', airing: { episodeId: 'e', start: 720, end: 780, replaces: [] } },
      'Added Crates #1 at 12:00',
    ],
    [{ type: 'remove', airingId: 'b' }, 'Deleted Echo unit #1 Low tide'],
    [
      { type: 'move', airingId: 'a', slot: { start: 0, end: 60, startMode: 'soft' } },
      'Set Crates #1 to 00:00–01:00',
    ],
    [{ type: 'swap', airingId: 'a', withId: 'b' }, 'Swapped Crates #1 and Echo unit #1 Low tide'],
    [{ type: 'episode', airingId: 'a', episodeId: 'e' }, 'Replaced Crates #1 with Crates #1'],
    [{ type: 'tracks', airingId: 'a', keys: [], previous: [] }, 'Changed the tracks of Crates #1'],
    [{ type: 'refresh', airingId: 'gone' }, 'Updated airing from its episode'],
  ])('describes %o', (edit, text) => {
    expect(describeEdit(edit, before, after)).toBe(text);
  });
});
