import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Day, DayRepository } from '@/entities/day';
import { getProblemCode } from '@/shared/api';
import { mockDependencies, WALK } from '@tests/support/app';
import { moveClock, setClock, TODAY, TOMORROW, YESTERDAY } from '@tests/support/schedule';

const NOBODY = '00000000-0000-4000-8000-00000000dead';

const refusal = (request: Promise<unknown>) =>
  request.then(
    () => 'accepted',
    (error: unknown) => getProblemCode(error),
  );

async function dayAt(repository: DayRepository, date: string, index = 0): Promise<Day> {
  const { channels } = await repository.getDate(date);
  const day = channels[index]?.day;
  if (!day) {
    throw new Error(`No day on ${date}`);
  }
  return day;
}

const startOf = (day: Day, start: number) => day.airings.find((airing) => airing.start === start)!;

beforeEach(() => {
  setClock('14:20:10');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('days over HTTP', () => {
  it('reads a date, its channels, and the built days around it', async () => {
    const { dayRepository } = mockDependencies();

    const { channels, clockOffsetMs } = await dayRepository.getDate(TODAY);
    expect(clockOffsetMs).toBe(0);
    expect(channels.map(({ channel }) => channel.title)).toEqual(['Traumprinz', 'Yurets']);
    expect(channels[1]?.day).toMatchObject({ ready: false, sentVersion: null });
    expect(await dayRepository.calendar(TODAY, TOMORROW)).toEqual([
      { channelId: 1, date: TODAY, ready: true },
      { channelId: 2, date: TODAY, ready: false },
      { channelId: 1, date: TOMORROW, ready: true },
      { channelId: 2, date: TOMORROW, ready: false },
    ]);
  });

  it('raises the version with every change and refuses an old one', async () => {
    const { dayRepository } = mockDependencies();
    const day = await dayAt(dayRepository, TODAY);
    const { id } = startOf(day, 1080);

    const after = await dayRepository.remove(day, day.version, id);
    expect(after).toMatchObject({ version: day.version + 1, ready: false, sentVersion: 1 });
    expect(after.holes).toEqual([{ start: 1080, end: 1200, reason: 'removed', blocking: true }]);
    expect(await refusal(dayRepository.remove(day, day.version, id))).toBe('stale_version');
    expect(await refusal(dayRepository.rebuild(day, day.version, true))).toBe('stale_version');
    expect(await refusal(dayRepository.remove(day, after.version, id))).toBe('airing_not_found');
    expect(await refusal(dayRepository.getAiring(day, id))).toBe('airing_not_found');
  });

  it('refuses what has begun, what overlaps, and a day that is over', async () => {
    const { dayRepository } = mockDependencies();
    const day = await dayAt(dayRepository, TODAY);
    const { version } = day;
    const crates = startOf(day, 1080);
    const slot = { start: 1000, end: 1100, startMode: 'soft' } as const;

    expect(await refusal(dayRepository.remove(day, version, startOf(day, 780).id))).toBe(
      'airing_locked',
    );
    expect(await refusal(dayRepository.swap(day, version, crates.id, startOf(day, 780).id))).toBe(
      'airing_locked',
    );
    expect(await refusal(dayRepository.swap(day, version, crates.id, NOBODY))).toBe(
      'airing_not_found',
    );
    expect(await refusal(dayRepository.changeSlot(day, version, crates.id, slot))).toBe(
      'airings_overlap',
    );
    expect(
      await refusal(dayRepository.changeSlot(day, version, crates.id, { ...slot, start: 860 })),
    ).toBe('airing_locked');
    const past = await dayAt(dayRepository, YESTERDAY);
    expect(await refusal(dayRepository.remove(past, 1, past.airings[0]!.id))).toBe('day_read_only');
  });

  it('puts only ready episodes of active programmes on air', async () => {
    const { dayRepository, episodeRepository, programmeRepository } = mockDependencies();
    const day = await dayAt(dayRepository, TOMORROW, 1);
    const target = day.airings[0]!;
    const airing = { start: 600, end: 660, replaces: [] };
    const put = (episodeId: string, version = day.version) =>
      dayRepository.insert(day, version, { ...airing, episodeId });

    const draft = (await episodeRepository.list(WALK, null)).items[0]!;
    expect(await refusal(put(draft.id))).toBe('episode_is_draft');
    expect(await refusal(put(NOBODY))).toBe('episode_not_found');
    expect(
      await refusal(
        dayRepository.insert(day, day.version, {
          ...airing,
          end: 700,
          episodeId: target.episodeId!,
        }),
      ),
    ).toBe('airings_overlap');
    await programmeRepository.setArchived(target.programmeId!, true);
    expect(await refusal(put(target.episodeId!))).toBe('programme_archived');
    expect(
      await refusal(dayRepository.replaceTracks(day, day.version, target.id, ['nothing'])),
    ).toBe('unknown_tracks');
  });

  it('builds a day once, within two weeks', async () => {
    const { dayRepository } = mockDependencies();
    const ref = { channelId: 1, date: '2026-12-28' };

    const day = await dayRepository.build(ref);
    expect(day.holes.map(({ reason }) => reason)).toEqual(['no_episode', 'uncovered', 'uncovered']);
    expect(await refusal(dayRepository.build(ref))).toBe('day_exists');
    expect(await refusal(dayRepository.build({ ...ref, date: '2027-02-01' }))).toBe(
      'day_out_of_range',
    );
    expect(await refusal(dayRepository.rebuild({ ...ref, channelId: 2 }, 1, true))).toBe(
      'day_not_found',
    );
    expect(await refusal(dayRepository.remove({ ...ref, channelId: 2 }, 1, NOBODY))).toBe(
      'day_not_found',
    );
  });

  it('does not fill what had begun when the day was built', async () => {
    const { dayRepository } = mockDependencies();
    const day = await dayAt(dayRepository, TODAY);

    const after = await dayRepository.rebuild(day, day.version, false);
    expect(after.airings.map(({ start }) => start)).toEqual(
      day.airings.filter(({ start }) => start < 862).map(({ start }) => start),
    );
    moveClock('23:59:30');
    await dayRepository.send();
    expect(await dayAt(dayRepository, TODAY)).toMatchObject({ ready: true });
  });
});
