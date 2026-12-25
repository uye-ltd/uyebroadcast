import { queryOptions } from '@tanstack/react-query';

import type { ChannelRepository } from './repository';

/** Query keys of channels. */
export const channelKeys = {
  all: ['channels'] as const,
};

/** Query options of channels read through `repository`. */
export const channelQueries = {
  list: (repository: ChannelRepository) =>
    queryOptions({ queryKey: channelKeys.all, queryFn: () => repository.list() }),
};
