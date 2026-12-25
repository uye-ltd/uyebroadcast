import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';

import type { Programme, ProgrammeFilter, ProgrammePage } from './programme';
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
  /** Every programme, archived ones too, for choosing and naming them. */
  all: (repository: ProgrammeRepository) =>
    queryOptions({
      queryKey: [...programmeKeys.lists(), 'all'],
      queryFn: async () => {
        const items: Programme[] = [];
        let cursor: string | null = null;
        do {
          const page: ProgrammePage = await repository.list({ q: '', archived: null }, cursor);
          items.push(...page.items);
          cursor = page.nextCursor;
        } while (cursor !== null);
        return items;
      },
    }),
  detail: (repository: ProgrammeRepository, id: string) =>
    queryOptions({
      queryKey: programmeKeys.detail(id),
      queryFn: () => repository.get(id),
    }),
};
