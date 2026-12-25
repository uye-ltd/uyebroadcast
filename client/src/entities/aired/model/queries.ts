import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';

import type { Play, PlayFilters } from './aired';
import type { AiredRepository } from './repository';

/** The most the API gives in one page. */
const PAGE = 100;

/** The API cannot ask for one airing, so its plays are picked from those of the date. */
async function playsOfAiring(
  repository: AiredRepository,
  { channelId, date, airingId, from }: AiringPlays,
): Promise<readonly Play[]> {
  const found: Play[] = [];
  let cursor: string | null = null;
  do {
    const page = await repository.list({ channelId, since: date, until: date }, cursor, PAGE);
    found.push(...page.items.filter((play) => play.airingId === airingId));
    const oldest = page.items.at(-1);
    // Newest first: once past the start of the airing there is nothing more of it.
    cursor = oldest && Date.parse(oldest.startedAt) >= from ? page.nextCursor : null;
  } while (cursor !== null);
  return found.toReversed();
}

export interface AiringPlays {
  readonly channelId: number;
  readonly date: string;
  readonly airingId: string;
  /** When the airing was to start, in milliseconds. */
  readonly from: number;
}

/** Query options of the log read through `repository`. */
export const airedQueries = {
  list: (repository: AiredRepository, filters: PlayFilters) =>
    infiniteQueryOptions({
      queryKey: ['aired', 'list', filters] as const,
      queryFn: ({ pageParam }) => repository.list(filters, pageParam),
      initialPageParam: null as string | null,
      getNextPageParam: (page) => page.nextCursor,
      staleTime: 0,
    }),
  /** What one airing played, in the order it was played. */
  airing: (repository: AiredRepository, wanted: AiringPlays) =>
    queryOptions({
      queryKey: ['aired', 'airing', wanted] as const,
      queryFn: () => playsOfAiring(repository, wanted),
      staleTime: 0,
    }),
};
