import { createRequiredContext } from '@/shared/lib/react';

import type { AiredRepository } from './repository';

const { Provider, useValue } = createRequiredContext<AiredRepository>('AiredRepositoryContext');

/** Provides the log repository; the application wires the adapter here. */
export const AiredRepositoryProvider = Provider;

/** Returns the log repository from the nearest provider. */
export const useAiredRepository = useValue;
