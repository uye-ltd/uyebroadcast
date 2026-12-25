import { createRequiredContext } from '@/shared/lib/react';

import type { DayRepository } from './repository';

const { Provider, useValue } = createRequiredContext<DayRepository>('DayRepositoryContext');

/** Provides the day repository; the application wires the adapter here. */
export const DayRepositoryProvider = Provider;

/** Returns the day repository from the nearest provider. */
export const useDayRepository = useValue;
