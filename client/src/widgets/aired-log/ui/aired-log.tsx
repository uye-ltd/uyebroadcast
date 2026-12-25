import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { airedQueries, useAiredRepository } from '@/entities/aired';
import type { Play, PlayFilters } from '@/entities/aired';
import { channelQueries, useChannelRepository } from '@/entities/channel';
import type { Channel } from '@/entities/channel';
import { episodeName } from '@/entities/day';
import { getErrorMessage } from '@/shared/api';
import { dateOf, formatDate, formatTimeOfDay } from '@/shared/lib/time';
import {
  Button,
  DateField,
  EmptyState,
  ErrorState,
  LoadMore,
  Notice,
  Select,
  Spinner,
} from '@/shared/ui';

import styles from './aired-log.module.css';

const ALL = 0;

/** `14:19`, UTC. */
const timeOf = (startedAt: string): string => {
  const at = new Date(startedAt);
  return formatTimeOfDay(at.getUTCHours() * 60 + at.getUTCMinutes());
};

export interface AiredLogProps {
  readonly filters: PlayFilters;
  readonly onFilters: (filters: PlayFilters) => void;
  /** Draws the link to the airing of a play on the schedule. */
  readonly renderAiringLink: (
    airing: { readonly date: string; readonly channel: number; readonly airing: string },
    text: string,
  ) => ReactNode;
  /** Draws the link to every play of a track. */
  readonly renderTrackLink: (trackKey: string, label: string, text: string) => ReactNode;
}

type Links = Pick<AiredLogProps, 'renderAiringLink' | 'renderTrackLink'>;

function Filters({
  filters,
  channels,
  onFilters,
}: Pick<AiredLogProps, 'filters' | 'onFilters'> & {
  readonly channels: readonly Channel[];
}): ReactNode {
  const { channelId, since, until } = filters;
  const options = [
    { value: ALL, label: 'All channels' },
    ...channels.map(({ id, title, archived }) => ({
      value: id,
      label: archived ? `${title} (archived)` : title,
    })),
  ];
  const reversed = since !== undefined && until !== undefined && since > until;
  return (
    <div className={styles.filters} role="search" aria-label="Filters of the log">
      <div className={styles.channel}>
        <Select
          label="Channel"
          options={options}
          value={channelId ?? ALL}
          onValueChange={(value) => {
            onFilters({ ...filters, channelId: value === ALL ? undefined : value });
          }}
        />
      </div>
      <DateField
        label="From"
        value={since ?? ''}
        onValueChange={(date) => {
          onFilters({ ...filters, since: date || undefined });
        }}
      />
      <DateField
        label="To"
        value={until ?? ''}
        error={reversed ? 'Earlier than From' : undefined}
        onValueChange={(date) => {
          onFilters({ ...filters, until: date || undefined });
        }}
      />
      {Object.values(filters).some((value) => value !== undefined) && (
        <Button
          onClick={() => {
            onFilters({});
          }}
        >
          Clear filters
        </Button>
      )}
    </div>
  );
}

/** What the track was part of. */
function Source({
  play,
  renderAiringLink,
}: Pick<Links, 'renderAiringLink'> & { readonly play: Play }): ReactNode {
  const { airingId, programmeTitle, episodeNumber, episodeTitle } = play;
  if (airingId === null) {
    return <span className={styles.rotation}>Radio rotation</span>;
  }
  if (programmeTitle === null) {
    return <span className={styles.muted}>Airing no longer known</span>;
  }
  const episode = episodeNumber === null ? '' : `, ${episodeName({ episodeNumber, episodeTitle })}`;
  return renderAiringLink(
    { date: dateOf(Date.parse(play.startedAt)), channel: play.channelId, airing: airingId },
    `${programmeTitle}${episode}`,
  );
}

function Row({
  play,
  channel,
  renderAiringLink,
  renderTrackLink,
}: Links & { readonly play: Play; readonly channel: string }): ReactNode {
  return (
    <li className={styles.row} data-rotation={play.airingId === null || undefined}>
      <time className={styles.time} dateTime={play.startedAt}>
        {timeOf(play.startedAt)}
      </time>
      <span className={styles.on}>{channel}</span>
      <span className={styles.track}>
        <span className={styles.title}>
          {play.trackKey === null
            ? play.title
            : renderTrackLink(play.trackKey, `${play.title}, every play of it`, play.title)}
        </span>
        <span className={styles.muted}>{play.artist}</span>
      </span>
      <span className={styles.source}>
        <Source play={play} renderAiringLink={renderAiringLink} />
      </span>
    </li>
  );
}

function Plays({
  plays,
  channels,
  ...links
}: Links & {
  readonly plays: readonly Play[];
  readonly channels: readonly Channel[];
}): ReactNode {
  const dates = Map.groupBy(plays, ({ startedAt }) => dateOf(Date.parse(startedAt)));
  return [...dates].map(([date, items]) => (
    <section key={date} className={styles.date} aria-label={formatDate(date)}>
      <h2 className={styles.heading}>{formatDate(date)}</h2>
      <ol className={styles.list}>
        {items.map((play) => (
          <Row
            key={play.id}
            play={play}
            channel={
              channels.find(({ id }) => id === play.channelId)?.title ??
              `Channel ${String(play.channelId)}`
            }
            {...links}
          />
        ))}
      </ol>
    </section>
  ));
}

/** Says that one track is looked for, and how to stop. */
function TrackNotice({
  plays,
  filters,
  onFilters,
}: Pick<AiredLogProps, 'filters' | 'onFilters'> & { readonly plays: readonly Play[] }): ReactNode {
  if (filters.trackKey === undefined) {
    return null;
  }
  const play = plays[0];
  return (
    <Notice
      actions={
        <Button
          size="sm"
          onClick={() => {
            onFilters({ ...filters, trackKey: undefined });
          }}
        >
          Show every track
        </Button>
      }
    >
      Only the plays of {play === undefined ? 'one track' : `${play.title} by ${play.artist}`}.
    </Notice>
  );
}

/** What the radio played, the newest first, in UTC. */
export function AiredLog(props: AiredLogProps): ReactNode {
  const { filters, onFilters } = props;
  const log = useInfiniteQuery(airedQueries.list(useAiredRepository(), filters));
  const channels = useQuery(channelQueries.list(useChannelRepository()));
  const plays = log.data?.pages.flatMap((page) => page.items) ?? [];
  const list = channels.data?.toSorted((a, b) => a.sortOrder - b.sortOrder) ?? [];
  const narrowed = Object.values(filters).some((value) => value !== undefined);
  const content = (): ReactNode => {
    if (log.isError && log.data === undefined) {
      return (
        <ErrorState
          title="Could not load the log"
          message={getErrorMessage(log.error)}
          onRetry={() => {
            void log.refetch();
          }}
        />
      );
    }
    if (log.isPending) {
      return <Spinner label="Loading the log" />;
    }
    if (plays.length === 0) {
      return (
        <EmptyState title="No aired tracks to show">
          {narrowed
            ? 'Nothing matches. Change the channel or the dates, or clear the filters.'
            : 'The radio reports every track that it plays, through the message broker. Reports may arrive late, for example after the broker was away.'}
        </EmptyState>
      );
    }
    return <Plays plays={plays} channels={list} {...props} />;
  };
  return (
    <div className={styles.root}>
      <Filters filters={filters} channels={list} onFilters={onFilters} />
      <TrackNotice plays={plays} filters={filters} onFilters={onFilters} />
      {content()}
      {log.isError && log.data !== undefined && (
        <Notice
          tone="danger"
          actions={
            <Button
              size="sm"
              onClick={() => {
                void (log.isFetchNextPageError ? log.fetchNextPage() : log.refetch());
              }}
            >
              Try again
            </Button>
          }
        >
          Could not load more of the log. {getErrorMessage(log.error)}
        </Notice>
      )}
      <LoadMore
        more={log.hasNextPage && !log.isError}
        loading={log.isFetchingNextPage}
        onMore={() => {
          void log.fetchNextPage();
        }}
      />
    </div>
  );
}
