import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import type { ProgrammeFilter } from './programme';
import type { ProgrammeRepository } from './repository';

/** Query keys of programmes. */
export const programmeKeys = {
  all: ['programmes'] as const,
  lists: () => [...programmeKeys.all, 'list'] as const,
  detail: (id: string) => [...programmeKeys.all, 'detail', id] as const,
};

/** Query options of programmes read through `repository`. */
export const programmeQueries = {
  list: (repository: ProgrammeRepository, filter: ProgrammeFilter) =>
    infiniteQueryOptions({
      queryKey: [...programmeKeys.lists(), filter],
      queryFn: ({ pageParam, signal }) => repository.list(filter, pageParam, signal),
      initialPageParam: null as string | null,
      getNextPageParam: (page) => page.nextCursor,
      placeholderData: keepPreviousData,
    }),
  detail: (repository: ProgrammeRepository, id: string) =>
    queryOptions({
      queryKey: programmeKeys.detail(id),
      queryFn: () => repository.get(id),
    }),
};
