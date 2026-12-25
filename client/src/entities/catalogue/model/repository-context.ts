import { createRequiredContext } from '@/shared/lib/react';

import type { CatalogueRepository } from './repository';

const { Provider, useValue } = createRequiredContext<CatalogueRepository>(
  'CatalogueRepositoryContext',
);

/** Provides the catalogue repository; the application wires the adapter here. */
export const CatalogueRepositoryProvider = Provider;

/** Returns the catalogue repository from the nearest provider. */
export const useCatalogueRepository = useValue;
