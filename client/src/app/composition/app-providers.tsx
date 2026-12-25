import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { AiredRepositoryProvider } from '@/entities/aired';
import { CatalogueRepositoryProvider } from '@/entities/catalogue';
import { ChannelRepositoryProvider } from '@/entities/channel';
import { CoverRepositoryProvider } from '@/entities/cover';
import { DayRepositoryProvider } from '@/entities/day';
import { EpisodeRepositoryProvider } from '@/entities/episode';
import { AudioSourceProvider, PlaybackProvider } from '@/entities/playback';
import { ProgrammeRepositoryProvider } from '@/entities/programme';
import { RulesRepositoryProvider } from '@/entities/rule';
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
              <AudioSourceProvider value={dependencies.audioSource}>
                <ChannelRepositoryProvider value={dependencies.channelRepository}>
                  <RulesRepositoryProvider value={dependencies.rulesRepository}>
                    <DayRepositoryProvider value={dependencies.dayRepository}>
                      <AiredRepositoryProvider value={dependencies.airedRepository}>
                        {children}
                      </AiredRepositoryProvider>
                    </DayRepositoryProvider>
                  </RulesRepositoryProvider>
                </ChannelRepositoryProvider>
              </AudioSourceProvider>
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
