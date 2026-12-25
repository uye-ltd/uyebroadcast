import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { createHttpAiredRepository } from '@/entities/aired';
import type { AiredRepository } from '@/entities/aired';
import { createHttpCatalogueRepository } from '@/entities/catalogue';
import type { CatalogueRepository } from '@/entities/catalogue';
import { createHttpChannelRepository } from '@/entities/channel';
import type { ChannelRepository } from '@/entities/channel';
import { createHttpCoverRepository } from '@/entities/cover';
import type { CoverRepository } from '@/entities/cover';
import { createHttpDayRepository } from '@/entities/day';
import type { DayRepository } from '@/entities/day';
import { createHttpEpisodeRepository } from '@/entities/episode';
import type { EpisodeRepository } from '@/entities/episode';
import { createHttpAudioSource } from '@/entities/playback';
import type { AudioSource } from '@/entities/playback';
import { createHttpProgrammeRepository } from '@/entities/programme';
import type { ProgrammeRepository } from '@/entities/programme';
import { createHttpRulesRepository } from '@/entities/rule';
import type { RulesRepository } from '@/entities/rule';
import { createHttpSessionRepository, sessionQueries } from '@/entities/session';
import type { SessionRepository } from '@/entities/session';
import { createApiClient, isApiError, isTransientError } from '@/shared/api';
import type { AppConfig } from '@/shared/config';
import type { Logger } from '@/shared/lib/logger';

/** Everything the component tree needs from the outside world. */
export interface AppDependencies {
  readonly logger: Logger;
  readonly queryClient: QueryClient;
  readonly sessionRepository: SessionRepository;
  readonly programmeRepository: ProgrammeRepository;
  readonly episodeRepository: EpisodeRepository;
  readonly catalogueRepository: CatalogueRepository;
  readonly coverRepository: CoverRepository;
  readonly audioSource: AudioSource;
  readonly channelRepository: ChannelRepository;
  readonly rulesRepository: RulesRepository;
  readonly dayRepository: DayRepository;
  readonly airedRepository: AiredRepository;
}

/** Creates a query client that logs failed queries and mutations. */
export function createQueryClient(
  logger: Logger,
  onUnauthorized: (client: QueryClient) => void = () => undefined,
): QueryClient {
  const check = (error: unknown): void => {
    if (isApiError(error, 401)) {
      onUnauthorized(client);
    }
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        logger.error('Query failed', { error, queryKey: query.queryKey });
        check(error);
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        logger.error('Mutation failed', { error, mutationKey: mutation.options.mutationKey });
        check(error);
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
  return client;
}

/** Composition root: binds ports to adapters for the running application. */
export function createDependencies(config: AppConfig, logger: Logger): AppDependencies {
  const apiClient = createApiClient({ baseUrl: config.apiBaseUrl });
  const sessionRepository = createHttpSessionRepository(apiClient);
  return {
    logger,
    // A 401 from any request means the session is over: read it again, so the gate asks to sign in.
    queryClient: createQueryClient(logger, (client) => {
      void client.invalidateQueries(sessionQueries.me(sessionRepository));
    }),
    sessionRepository,
    programmeRepository: createHttpProgrammeRepository(apiClient),
    episodeRepository: createHttpEpisodeRepository(apiClient),
    catalogueRepository: createHttpCatalogueRepository(apiClient),
    coverRepository: createHttpCoverRepository(apiClient, config.apiBaseUrl),
    audioSource: createHttpAudioSource(config.apiBaseUrl),
    channelRepository: createHttpChannelRepository(apiClient),
    rulesRepository: createHttpRulesRepository(apiClient),
    dayRepository: createHttpDayRepository(apiClient),
    airedRepository: createHttpAiredRepository(apiClient),
  };
}
