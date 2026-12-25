import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { CatalogueRepositoryProvider } from '@/entities/catalogue';
import { CoverRepositoryProvider } from '@/entities/cover';
import { EpisodeRepositoryProvider } from '@/entities/episode';
import { AudioSourceProvider, PlaybackProvider } from '@/entities/playback';
import { ProgrammeRepositoryProvider } from '@/entities/programme';
import { SessionRepositoryProvider } from '@/entities/session';
import { LoggerProvider } from '@/shared/lib/logger';
import { UiProvider } from '@/shared/ui';

import type { AppDependencies } from './dependencies';

function RepositoryProviders({
  dependencies,
  children,
}: {
  readonly dependencies: AppDependencies;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <SessionRepositoryProvider value={dependencies.sessionRepository}>
      <ProgrammeRepositoryProvider value={dependencies.programmeRepository}>
        <EpisodeRepositoryProvider value={dependencies.episodeRepository}>
          <CatalogueRepositoryProvider value={dependencies.catalogueRepository}>
            <CoverRepositoryProvider value={dependencies.coverRepository}>
              <AudioSourceProvider value={dependencies.audioSource}>{children}</AudioSourceProvider>
            </CoverRepositoryProvider>
          </CatalogueRepositoryProvider>
        </EpisodeRepositoryProvider>
      </ProgrammeRepositoryProvider>
    </SessionRepositoryProvider>
  );
}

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
        <RepositoryProviders dependencies={dependencies}>
          <PlaybackProvider>
            <UiProvider>{children}</UiProvider>
          </PlaybackProvider>
        </RepositoryProviders>
      </LoggerProvider>
    </QueryClientProvider>
  );
}
