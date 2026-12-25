import type { ReactNode } from 'react';

import type { AiringDetail } from '@/entities/day';
import { NOISE_LIMIT_MS } from '@/entities/episode';
import { PlayButton } from '@/entities/playback';
import { TrackSummary } from '@/entities/track';
import { appendTracks } from '@/features/edit-tracklist';
import { formatDuration } from '@/shared/lib/time';
import { DurationMeter, Notice } from '@/shared/ui';

import styles from './airing-panel.module.css';

/** How the tracks fill the time, and what the crossfades of the channel take from them. */
export function AiringMeter({
  airing,
}: {
  readonly airing: Omit<AiringDetail, 'tracks'>;
}): ReactNode {
  const { totalMs, effectiveMs, slotMs, trackCount } = airing;
  const lost = totalMs - effectiveMs;
  const noise = slotMs - effectiveMs;
  return (
    <>
      <DurationMeter
        label={`${String(trackCount)} ${trackCount === 1 ? 'track' : 'tracks'}`}
        totalMs={totalMs}
        slotMs={slotMs}
        toleranceMs={NOISE_LIMIT_MS}
      />
      {lost > 0 && noise <= NOISE_LIMIT_MS && (
        <p className={styles.hint}>
          Crossfades take {formatDuration(lost)}: it lasts {formatDuration(effectiveMs)} on air.
        </p>
      )}
      {lost > 0 && noise > NOISE_LIMIT_MS && totalMs >= slotMs - NOISE_LIMIT_MS && (
        <Notice tone="warning">
          Crossfades take {formatDuration(lost)}, so it lasts {formatDuration(effectiveMs)} on air
          and ends with {formatDuration(noise)} of noise. The day still goes on air; one or two more
          tracks fix it.
        </Notice>
      )}
    </>
  );
}

/** The tracks an airing plays, to look at and to listen to. */
export function AiringTracks({ airing }: { readonly airing: AiringDetail }): ReactNode {
  return airing.tracks.length === 0 ? (
    <p className={styles.hint}>No tracks.</p>
  ) : (
    <ol className={styles.tracks} aria-label="Tracks of this airing">
      {appendTracks([], airing.tracks).map(({ id, track }, index) => (
        <li key={id} className={styles.track}>
          <span className={styles.position}>{index + 1}</span>
          <TrackSummary track={track} />
          <span className={styles.duration}>
            {track.durationMs === null ? '–:––' : formatDuration(track.durationMs)}
          </span>
          <PlayButton queue={airing.tracks} index={index} />
        </li>
      ))}
    </ol>
  );
}
