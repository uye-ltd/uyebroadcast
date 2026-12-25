import type { ReactNode } from 'react';

import { MAX_TRACKS, NOISE_LIMIT_MS, totalDuration } from '@/entities/episode';
import type { TrackUsage } from '@/entities/episode';
import { TracklistEditor } from '@/features/edit-tracklist';
import { Checkbox, DurationMeter } from '@/shared/ui';

import { problemOf } from '../model/episode-draft';
import type { EpisodeValues } from '../model/episode-draft';

import { EpisodeDetails } from './episode-details';

import styles from './episode-editor.module.css';

/** The episode being built: how full it is, whether it may air, its fields, and its tracks. */
export function TracklistPane({
  values,
  slotMs,
  usage,
  onChange,
}: {
  readonly values: EpisodeValues;
  readonly slotMs: number;
  readonly usage: TrackUsage | undefined;
  readonly onChange: (change: Partial<EpisodeValues>) => void;
}): ReactNode {
  const problem = problemOf(values, slotMs);
  const count = values.items.length;
  return (
    <>
      <div className={styles.meter}>
        <DurationMeter
          label={`${String(count)} ${count === 1 ? 'track' : 'tracks'}`}
          totalMs={totalDuration(values.items.map((item) => item.track))}
          slotMs={slotMs}
          toleranceMs={NOISE_LIMIT_MS}
        />
      </div>
      <div className={styles.ready}>
        <Checkbox
          label="Ready for air"
          checked={problem === null && values.status === 'ready'}
          disabled={problem !== null}
          onCheckedChange={(ready) => {
            onChange({ status: ready ? 'ready' : 'draft' });
          }}
        />
        <span className={styles.reason}>{problem ?? 'Only ready episodes go on air.'}</span>
      </div>
      <EpisodeDetails values={values} onChange={onChange} />
      {count > MAX_TRACKS && (
        <p role="alert">An episode holds at most {MAX_TRACKS} tracks. Remove some to save.</p>
      )}
      <TracklistEditor
        items={values.items}
        usage={usage}
        onChange={(items) => {
          onChange({ items });
        }}
      />
    </>
  );
}
