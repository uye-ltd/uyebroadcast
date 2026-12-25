import type { ReactNode } from 'react';

import { PlayButton } from '@/entities/playback';
import { TrackSummary } from '@/entities/track';
import type { Track } from '@/entities/track';
import { formatDuration } from '@/shared/lib/time';
import { Button, VisuallyHidden } from '@/shared/ui';

import { walkAddKeys } from '../model/walk-add-keys';

import styles from './track-picker.module.css';

/** Tracks with keys to listen to them and to add them. */
export function TrackResults({
  label,
  tracks,
  added,
  onAdd,
}: {
  readonly label: string;
  readonly tracks: readonly Track[];
  /** Keys that the tracklist already holds. */
  readonly added: ReadonlySet<string>;
  readonly onAdd: (tracks: readonly Track[]) => void;
}): ReactNode {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- arrow keys move between the keys inside
    <ul className={styles.results} aria-label={label} onKeyDown={walkAddKeys}>
      {tracks.map((track, index) => (
        <li key={`${track.key} ${String(index)}`} className={styles.result}>
          <PlayButton queue={tracks} index={index} />
          <TrackSummary track={track}>
            {added.has(track.key) && <span className={styles.added}>In the tracklist</span>}
          </TrackSummary>
          <span className={styles.duration}>
            {track.durationMs === null ? (
              <>
                <span aria-hidden="true">–:––</span>
                <VisuallyHidden>No duration</VisuallyHidden>
              </>
            ) : (
              formatDuration(track.durationMs)
            )}
          </span>
          <Button
            size="sm"
            data-add
            aria-label={`Add ${track.title}`}
            onClick={() => {
              onAdd([track]);
            }}
          >
            Add
          </Button>
        </li>
      ))}
    </ul>
  );
}
