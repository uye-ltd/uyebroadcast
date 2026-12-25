import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';

import type { EpisodeRepository } from './repository';

/** Query keys of episodes. */
export const episodeKeys = {
  all: ['episodes'] as const,
  lists: () => [...episodeKeys.all, 'list'] as const,
  detail: (id: string) => [...episodeKeys.all, 'detail', id] as const,
  usage: (id: string) => [...episodeKeys.all, 'usage', id] as const,
};

/** Query options of episodes read through `repository`. */
export const episodeQueries = {
  list: (repository: EpisodeRepository, programmeId: string) =>
    infiniteQueryOptions({
      queryKey: [...episodeKeys.lists(), programmeId],
      queryFn: ({ pageParam }) => repository.list(programmeId, pageParam),
      initialPageParam: null as string | null,
      getNextPageParam: (page) => page.nextCursor,
    }),
  detail: (repository: EpisodeRepository, id: string) =>
    queryOptions({
      queryKey: episodeKeys.detail(id),
      queryFn: () => repository.get(id),
    }),
  usage: (repository: EpisodeRepository, id: string) =>
    queryOptions({
      queryKey: episodeKeys.usage(id),
      queryFn: () => repository.usage(id),
    }),
};
