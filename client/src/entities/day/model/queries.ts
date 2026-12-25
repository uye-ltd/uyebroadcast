import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';

import { addDays, addMonths, lastDayOf, monthOf } from '@/shared/lib/time';

import type { DayRef } from './day';
import type { DayRepository } from './repository';

/** Two editors see each other's changes within this time. */
const REFRESH_MS = 15_000;

/** Query keys of days. */
export const dayKeys = {
  all: ['days'] as const,
  date: (date: string) => [...dayKeys.all, 'date', date] as const,
  airings: ({ channelId, date }: DayRef) => [...dayKeys.all, 'airing', date, channelId] as const,
};

/** Query options of days read through `repository`. */
export const dayQueries = {
  /** Read again while it is on the screen. */
  date: (repository: DayRepository, date: string) =>
    queryOptions({
      queryKey: dayKeys.date(date),
      queryFn: () => repository.getDate(date),
      staleTime: REFRESH_MS / 3,
      refetchInterval: REFRESH_MS,
    }),
  calendar: (repository: DayRepository, since: string, until: string) =>
    queryOptions({
      queryKey: [...dayKeys.all, 'calendar', since, until] as const,
      queryFn: () => repository.calendar(since, until),
      staleTime: 0,
    }),
  /** The days that are over, a month to a page, the newest month first. */
  past: (repository: DayRepository, today: string) => {
    const yesterday = addDays(today, -1);
    return infiniteQueryOptions({
      queryKey: [...dayKeys.all, 'past', today] as const,
      queryFn: async ({ pageParam: month }) => {
        const last = lastDayOf(month);
        const until = last < yesterday ? last : yesterday;
        return { month, until, days: await repository.calendar(`${month}-01`, until) };
      },
      initialPageParam: monthOf(yesterday),
      getNextPageParam: (page) => addMonths(page.month, -1),
      staleTime: 5 * 60_000,
    });
  },
  /** The tracks of an airing at a version of its day. */
  airing: (repository: DayRepository, ref: DayRef, version: number, airingId: string) =>
    queryOptions({
      queryKey: [...dayKeys.airings(ref), airingId, version] as const,
      queryFn: () => repository.getAiring(ref, airingId),
    }),
};
