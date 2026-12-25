import type { ReactNode } from 'react';

import { CoverImage } from '@/shared/ui';

import { artistLine } from '../model/track';
import type { Track } from '../model/track';

import styles from './track-summary.module.css';

/** Cover, title, and artists of a track; `children` adds marks under them. */
export function TrackSummary({
  track,
  children,
}: {
  readonly track: Track;
  readonly children?: ReactNode;
}): ReactNode {
  const release = [track.releaseTitle, track.label, track.year].filter((part) => part !== null);
  return (
    <span className={styles.root}>
      <CoverImage src={track.coverUrl} />
      <span className={styles.text}>
        <span className={styles.title} title={track.title}>
          {track.title}
        </span>
        <span className={styles.meta} title={release.join(' · ')}>
          {artistLine(track.artists)}
          {release.length > 0 && <span className={styles.release}> · {release.join(' · ')}</span>}
        </span>
        {children}
      </span>
    </span>
  );
}
