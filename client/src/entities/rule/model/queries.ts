import { queryOptions } from '@tanstack/react-query';

import type { RulesRepository } from './repository';

/** Query keys of rules. */
export const rulesKeys = {
  all: ['rules'] as const,
  channel: (channelId: number) => [...rulesKeys.all, channelId] as const,
};

/** Query options of rules read through `repository`. */
export const rulesQueries = {
  channel: (repository: RulesRepository, channelId: number, since: string) =>
    queryOptions({
      queryKey: [...rulesKeys.channel(channelId), since],
      queryFn: () => repository.get(channelId, since),
    }),
};
