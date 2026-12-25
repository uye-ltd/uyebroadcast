import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { episodeQueries, NOISE_LIMIT_MS, useEpisodeRepository } from '@/entities/episode';
import type { EpisodeSummary } from '@/entities/episode';
import type { Programme } from '@/entities/programme';
import { getErrorMessage } from '@/shared/api';
import { formatDuration, formatMinutes } from '@/shared/lib/time';
import { ErrorState, LoadMore, Select, Spinner } from '@/shared/ui';

import styles from './edit-day.module.css';

/** What is chosen to go on air. */
export interface Choice {
  readonly programmeId: string | null;
  readonly episode: EpisodeSummary | null;
}

const nameOf = ({ number, title }: EpisodeSummary): string =>
  title === null ? `#${String(number)}` : `#${String(number)} ${title}`;

/** How the tracks fill the time, if that needs a word. */
function fitText(totalMs: number, slotMs: number): string | null {
  const short = slotMs - totalMs;
  if (short <= 0) {
    return null;
  }
  return short <= NOISE_LIMIT_MS
    ? `${formatDuration(short)} of noise at the end`
    : `${formatDuration(short)} too short: the day would not go on air`;
}

function EpisodeRow({
  episode,
  slotMs,
  chosen,
  airs,
  onChoose,
}: {
  readonly episode: EpisodeSummary;
  readonly slotMs: number;
  readonly chosen: boolean;
  /** Where the episode already airs on this date. */
  readonly airs: string | null;
  readonly onChoose: () => void;
}): ReactNode {
  const notes = [fitText(episode.totalMs, slotMs), airs].filter((note) => note !== null);
  return (
    <li>
      <button type="button" className={styles.episode} aria-pressed={chosen} onClick={onChoose}>
        <span className={styles.name}>{nameOf(episode)}</span>
        <span>{formatDuration(episode.totalMs)}</span>
        {notes.length > 0 && <span className={styles.note}>{notes.join('. ')}</span>}
      </button>
    </li>
  );
}

function Episodes({
  programmeId,
  slotMs,
  chosenId,
  airsAt,
  onChoose,
}: {
  readonly programmeId: string;
  readonly slotMs: number;
  readonly chosenId: string | undefined;
  readonly airsAt: (episodeId: string) => string | null;
  readonly onChoose: (episode: EpisodeSummary) => void;
}): ReactNode {
  const episodes = useInfiniteQuery(episodeQueries.ready(useEpisodeRepository(), programmeId));
  if (episodes.data === undefined) {
    return episodes.isError ? (
      <ErrorState
        title="Could not load the episodes"
        message={getErrorMessage(episodes.error)}
        onRetry={() => {
          void episodes.refetch();
        }}
      />
    ) : (
      <Spinner label="Loading the episodes" />
    );
  }
  const items = episodes.data.pages.flatMap((page) => page.items);
  if (items.length === 0) {
    return (
      <p className={styles.hint}>
        This programme has no ready episodes. Finish one on its page, or choose another programme.
      </p>
    );
  }
  return (
    <>
      <ul className={styles.episodes} aria-label="Ready episodes">
        {items.map((episode) => (
          <EpisodeRow
            key={episode.id}
            episode={episode}
            slotMs={slotMs}
            chosen={episode.id === chosenId}
            airs={airsAt(episode.id)}
            onChoose={() => {
              onChoose(episode);
            }}
          />
        ))}
      </ul>
      <LoadMore
        more={episodes.hasNextPage}
        loading={episodes.isFetchingNextPage}
        onMore={() => {
          void episodes.fetchNextPage();
        }}
      />
    </>
  );
}

/** Choice of a programme and then of one of its ready episodes. */
export function EpisodeChoice({
  programmes,
  choice,
  minutes,
  hint,
  airsAt,
  onChange,
}: {
  /** The programmes to choose from, in order. */
  readonly programmes: readonly Programme[];
  readonly choice: Choice;
  /** Length of the slot; `null` for the length of the programme. */
  readonly minutes: number | null;
  readonly hint?: string | undefined;
  readonly airsAt: (episodeId: string) => string | null;
  readonly onChange: (choice: Choice) => void;
}): ReactNode {
  const programme = programmes.find(({ id }) => id === choice.programmeId);
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>Episode</legend>
      <Select
        label="Programme"
        hint={hint}
        options={programmes.map(({ id, title, durationMinutes }) => ({
          value: id,
          label: `${title}, ${formatMinutes(durationMinutes)}`,
        }))}
        value={programme?.id ?? null}
        onValueChange={(programmeId) => {
          onChange({ programmeId, episode: null });
        }}
      />
      {programme !== undefined && (
        <Episodes
          key={programme.id}
          programmeId={programme.id}
          slotMs={(minutes ?? programme.durationMinutes) * 60_000}
          chosenId={choice.episode?.id}
          airsAt={airsAt}
          onChoose={(episode) => {
            onChange({ programmeId: programme.id, episode });
          }}
        />
      )}
    </fieldset>
  );
}
