import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { SessionRepositoryProvider } from '@/entities/session';
import { LoggerProvider } from '@/shared/lib/logger';
import { UiProvider } from '@/shared/ui';

import type { AppDependencies } from './dependencies';

/** Provides application dependencies to the component tree. */
export function AppProviders({
  dependencies,
  children,
}: {
  readonly dependencies: AppDependencies;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <QueryClientProvider client={dependencies.queryClient}>
      <LoggerProvider value={dependencies.logger}>
        <SessionRepositoryProvider value={dependencies.sessionRepository}>
          <UiProvider>{children}</UiProvider>
        </SessionRepositoryProvider>
      </LoggerProvider>
    </QueryClientProvider>
  );
}
