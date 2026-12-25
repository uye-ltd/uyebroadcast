import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { createHttpSessionRepository } from '@/entities/session';
import type { SessionRepository } from '@/entities/session';
import { createApiClient, isTransientError } from '@/shared/api';
import type { AppConfig } from '@/shared/config';
import type { Logger } from '@/shared/lib/logger';

/** Everything the component tree needs from the outside world. */
export interface AppDependencies {
  readonly logger: Logger;
  readonly queryClient: QueryClient;
  readonly sessionRepository: SessionRepository;
}

/** Creates a query client that logs failed queries and mutations. */
export function createQueryClient(logger: Logger): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        logger.error('Query failed', { error, queryKey: query.queryKey });
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        logger.error('Mutation failed', { error, mutationKey: mutation.options.mutationKey });
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Client errors, missing entities, and invalid responses fail the same way on every attempt.
        retry: (failureCount, error) => failureCount < 1 && isTransientError(error),
      },
    },
  });
}

/** Composition root: binds ports to adapters for the running application. */
export function createDependencies(config: AppConfig, logger: Logger): AppDependencies {
  const apiClient = createApiClient({ baseUrl: config.apiBaseUrl });
  return {
    logger,
    queryClient: createQueryClient(logger),
    sessionRepository: createHttpSessionRepository(apiClient),
  };
}
