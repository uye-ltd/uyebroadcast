import { queryOptions } from '@tanstack/react-query';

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
  /** The tracks of an airing at a version of its day. */
  airing: (repository: DayRepository, ref: DayRef, version: number, airingId: string) =>
    queryOptions({
      queryKey: [...dayKeys.airings(ref), airingId, version] as const,
      queryFn: () => repository.getAiring(ref, airingId),
    }),
};
