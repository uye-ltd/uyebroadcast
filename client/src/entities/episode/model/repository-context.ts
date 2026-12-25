import { createRequiredContext } from '@/shared/lib/react';

import type { EpisodeRepository } from './repository';

const { Provider, useValue } = createRequiredContext<EpisodeRepository>('EpisodeRepositoryContext');

/** Provides the episode repository; the application wires the adapter here. */
export const EpisodeRepositoryProvider = Provider;

/** Returns the episode repository from the nearest provider. */
export const useEpisodeRepository = useValue;
