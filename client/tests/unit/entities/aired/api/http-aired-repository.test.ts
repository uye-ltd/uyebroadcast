import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { airedQueries } from '@/entities/aired';
import type { AiredRepository, Play } from '@/entities/aired';
import { mockDependencies } from '@tests/support/app';
import { setClock, TODAY } from '@tests/support/schedule';

beforeEach(() => {
  setClock('14:20:10');
});

afterEach(() => {
  vi.useRealTimers();
});

const play = (id: string, time: string, airingId: string | null): Play => ({
  id,
  channelId: 1,
  startedAt: `${TODAY}T${time}:00Z`,
  airingId,
  trackKey: null,
  title: id,
  artist: 'Somebody',
  programmeTitle: null,
  episodeNumber: null,
  episodeTitle: null,
});

describe('the log over HTTP', () => {
  it('pages the plays and narrows them', async () => {
    const { airedRepository } = mockDependencies();

    const first = await airedRepository.list({}, null);
    const second = await airedRepository.list({}, first.nextCursor);
    expect(first.items).toHaveLength(50);
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);

    const [known] = first.items;
    const one = await airedRepository.list(
      { channelId: 1, since: TODAY, until: TODAY, trackKey: known!.trackKey! },
      null,
      5,
    );
    expect(one.items.every((item) => item.trackKey === known!.trackKey)).toBe(true);
  });
});

describe('the plays of an airing', () => {
  it('reads pages back to its start and puts them in the order of play', async () => {
    const pages = [
      { items: [play('c', '12:20', null), play('b', '12:10', 'x')], nextCursor: '1' },
      { items: [play('a', '12:01', 'x'), play('z', '11:50', null)], nextCursor: '2' },
    ];
    const list = vi.fn<AiredRepository['list']>((_filters, cursor) =>
      Promise.resolve(pages[Number(cursor ?? 0)]!),
    );
    const { queryClient } = mockDependencies();

    const plays = await queryClient.query(
      airedQueries.airing(
        { list },
        { channelId: 1, date: TODAY, airingId: 'x', from: Date.parse(`${TODAY}T12:00:00Z`) },
      ),
    );

    expect(plays.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(list).toHaveBeenCalledTimes(2);
  });
});
