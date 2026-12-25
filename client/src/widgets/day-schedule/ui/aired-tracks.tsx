import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { airedQueries, useAiredRepository } from '@/entities/aired';
import type { Airing, AiringDetail, DayRef, Phase } from '@/entities/day';
import { getErrorMessage } from '@/shared/api';
import { formatTimeOfDay, midnightOf } from '@/shared/lib/time';
import { Button, Notice, Spinner } from '@/shared/ui';

import styles from './airing-panel.module.css';

const REFRESH_MS = 30_000;

export interface AiredTracksProps extends DayRef {
  readonly airing: Airing;
  readonly phase: Phase;
  /** The plan, once read. */
  readonly detail: AiringDetail | undefined;
}

/** What the radio reports to have played of an airing that has begun. */
export function AiredTracks({
  channelId,
  date,
  airing,
  phase,
  detail,
}: AiredTracksProps): ReactNode {
  const begun = phase === 'live' || phase === 'past';
  const from = midnightOf(date) + airing.start * 60_000;
  const plays = useQuery({
    ...airedQueries.airing(useAiredRepository(), { channelId, date, airingId: airing.id, from }),
    enabled: begun,
    refetchInterval: phase === 'live' ? REFRESH_MS : false,
  });
  if (!begun) {
    return null;
  }
  const planned = detail && new Set(detail.tracks.map(({ key }) => key));
  const content = (): ReactNode => {
    if (plays.data === undefined) {
      return plays.isError ? (
        <Notice
          tone="danger"
          actions={
            <Button
              size="sm"
              onClick={() => {
                void plays.refetch();
              }}
            >
              Try again
            </Button>
          }
        >
          Could not load what was on air. {getErrorMessage(plays.error)}
        </Notice>
      ) : (
        <Spinner label="Loading what was on air" />
      );
    }
    if (plays.data.length === 0) {
      return (
        <p className={styles.hint}>
          The radio has reported no track of this airing. Reports may arrive late.
        </p>
      );
    }
    return (
      <ol className={styles.tracks} aria-label="Tracks that were on air">
        {plays.data.map((play) => {
          const at = new Date(play.startedAt);
          return (
            <li key={play.id} className={styles.play}>
              <time className={styles.position} dateTime={play.startedAt}>
                {formatTimeOfDay(at.getUTCHours() * 60 + at.getUTCMinutes())}
              </time>
              <span className={styles.played}>
                <span>{play.title}</span>
                <span className={styles.hint}>{play.artist}</span>
              </span>
              {planned && (play.trackKey === null || !planned.has(play.trackKey)) && (
                <span className={styles.hint}>Not in the plan</span>
              )}
            </li>
          );
        })}
      </ol>
    );
  };
  return (
    <section className={styles.group} aria-label="On air">
      <h3 className={styles.headingText}>On air</h3>
      {content()}
    </section>
  );
}
