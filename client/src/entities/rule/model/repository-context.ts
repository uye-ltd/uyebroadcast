import { createRequiredContext } from '@/shared/lib/react';

import type { RulesRepository } from './repository';

const { Provider, useValue } = createRequiredContext<RulesRepository>('RulesRepositoryContext');

/** Provides the rules repository; the application wires the adapter here. */
export const RulesRepositoryProvider = Provider;

/** Returns the rules repository from the nearest provider. */
export const useRulesRepository = useValue;
