import { createRequiredContext } from '@/shared/lib/react';

import type { ProgrammeRepository } from './repository';

const { Provider, useValue } = createRequiredContext<ProgrammeRepository>(
  'ProgrammeRepositoryContext',
);

/** Provides the programme repository; the application wires the adapter here. */
export const ProgrammeRepositoryProvider = Provider;

/** Returns the programme repository from the nearest provider. */
export const useProgrammeRepository = useValue;
