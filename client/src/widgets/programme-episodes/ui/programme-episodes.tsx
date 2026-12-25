import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { episodeQueries, EpisodeStatusBadge, useEpisodeRepository } from '@/entities/episode';
import type { EpisodeSummary } from '@/entities/episode';
import { CreateEpisodeButton } from '@/features/create-episode';
import { getErrorMessage } from '@/shared/api';
import { formatDuration } from '@/shared/lib/time';
import { DataTable, EmptyState, ErrorState, LoadMore, Spinner } from '@/shared/ui';

import styles from './programme-episodes.module.css';

export interface ProgrammeEpisodesProps {
  readonly programmeId: string;
  /** Draws the link to the editor of an episode. */
  readonly renderLink: (episode: EpisodeSummary) => ReactNode;
  readonly onCreated: (episodeId: string) => void;
}

function EpisodeTable({
  episodes,
  renderLink,
}: Pick<ProgrammeEpisodesProps, 'renderLink'> & {
  readonly episodes: readonly EpisodeSummary[];
}): ReactNode {
  return (
    <DataTable
      label="Episodes"
      rows={episodes}
      rowKey={(episode) => episode.id}
      columns={[
        { id: 'number', header: '#', align: 'end', fit: true, cell: (episode) => episode.number },
        {
          id: 'title',
          header: 'Title',
          cell: (episode) => <span className={styles.title}>{renderLink(episode)}</span>,
        },
        {
          id: 'status',
          header: 'Status',
          fit: true,
          cell: (episode) => <EpisodeStatusBadge status={episode.status} />,
        },
        {
          id: 'total',
          header: 'Total / slot',
          align: 'end',
          fit: true,
          cell: (episode) =>
            `${formatDuration(episode.totalMs)} / ${formatDuration(episode.slotMs)}`,
        },
      ]}
    />
  );
}

/** Episodes of a programme, with the key that adds one. */
export function ProgrammeEpisodes({
  programmeId,
  renderLink,
  onCreated,
}: ProgrammeEpisodesProps): ReactNode {
  const list = useInfiniteQuery(episodeQueries.list(useEpisodeRepository(), programmeId));
  const episodes = list.data?.pages.flatMap((page) => page.items) ?? [];
  const content = (): ReactNode => {
    if (list.isError) {
      return (
        <ErrorState
          title="Could not load the episodes"
          message={getErrorMessage(list.error)}
          onRetry={() => {
            void list.refetch();
          }}
        />
      );
    }
    if (list.isPending) {
      return <Spinner label="Loading episodes" />;
    }
    return episodes.length === 0 ? (
      <EmptyState title="No episodes yet">
        An episode is a tracklist that fills the length of the programme.
      </EmptyState>
    ) : (
      <EpisodeTable episodes={episodes} renderLink={renderLink} />
    );
  };
  return (
    <section className={styles.root} aria-labelledby="episodes-heading">
      <div className={styles.header}>
        <h2 id="episodes-heading" className={styles.heading}>
          Episodes
        </h2>
        <CreateEpisodeButton programmeId={programmeId} onCreated={onCreated} />
      </div>
      {content()}
      <LoadMore
        more={list.hasNextPage && !list.isError}
        loading={list.isFetchingNextPage}
        onMore={() => {
          void list.fetchNextPage();
        }}
      />
    </section>
  );
}
