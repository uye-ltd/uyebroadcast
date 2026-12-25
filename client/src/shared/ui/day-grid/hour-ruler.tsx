import type { ReactNode } from 'react';

import { formatTimeOfDay } from '@/shared/lib/time';

import styles from './day-grid.module.css';

// Two octaves make a day: noon starts the same pattern of long and short keys as midnight.
const SHORT_KEYS: ReadonlySet<number> = new Set([1, 3, 6, 8, 10]);
const HOURS = Array.from({ length: 24 }, (_, hour) => ({ hour, short: SHORT_KEYS.has(hour % 12) }));

export interface HourRulerProps {
  /** Minute of the day up to which the hours are dim. */
  readonly playedUntil?: number | undefined;
  /** Placement of the ruler in the layout around it. */
  readonly className?: string | undefined;
}

/** The 24 hours as piano keys; an hour is `--hour` high, set by an ancestor. */
export function HourRuler({ playedUntil = 0, className = '' }: HourRulerProps): ReactNode {
  return (
    <ol className={`${styles.ruler} ${className}`} aria-label="Hours, UTC">
      {HOURS.map(({ hour, short }) => (
        <li
          key={hour}
          className={styles.hour}
          data-short={short || undefined}
          data-played={(hour + 1) * 60 <= playedUntil || undefined}
        >
          {formatTimeOfDay(hour * 60)}
        </li>
      ))}
    </ol>
  );
}
