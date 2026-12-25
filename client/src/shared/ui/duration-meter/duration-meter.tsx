import { Meter } from '@base-ui/react/meter';
import type { CSSProperties, ReactNode } from 'react';

import { formatDuration } from '@/shared/lib/time';

import { fitOf } from './fit';
import type { Fit } from './fit';

import styles from './duration-meter.module.css';

export interface DurationMeterProps {
  readonly label: string;
  /** Length of the content. */
  readonly totalMs: number;
  /** Length that it has to fill. */
  readonly slotMs: number;
  /** How much shorter it may be: noise fills the rest. As much over the slot is not worth a word. */
  readonly toleranceMs: number;
}

const VERDICTS: Record<Fit, (difference: string) => string> = {
  short: (difference) => `${difference} short`,
  noise: (difference) => `${difference} of noise at the end`,
  full: () => 'Fills the slot',
  over: (difference) => `${difference} over, the end is cut`,
};

const percent = (part: number, whole: number): string =>
  `${String(whole === 0 ? 0 : (part / whole) * 100)}%`;

/** Length of the content against its slot: short, filled up with noise, full, or over. */
export function DurationMeter({
  label,
  totalMs,
  slotMs,
  toleranceMs,
}: DurationMeterProps): ReactNode {
  const fit = fitOf(totalMs, slotMs, toleranceMs);
  const verdict = VERDICTS[fit](formatDuration(totalMs - slotMs));
  const scale = Math.max(totalMs, slotMs);
  const parts = {
    '--filled': percent(Math.min(totalMs, slotMs), scale),
    '--slot': percent(slotMs, scale),
  } as CSSProperties;
  return (
    <Meter.Root
      value={totalMs}
      max={scale}
      getAriaValueText={() =>
        `${formatDuration(totalMs)} of ${formatDuration(slotMs)}, ${verdict.toLowerCase()}`
      }
      className={styles.root}
      data-fit={fit}
      style={parts}
    >
      <Meter.Label className={styles.label}>{label}</Meter.Label>
      <div className={styles.numbers}>
        <span>
          <span className={styles.total}>{formatDuration(totalMs)}</span>{' '}
          <span className={styles.slot}>of {formatDuration(slotMs)}</span>
        </span>
        <span className={styles.verdict}>{verdict}</span>
      </div>
      <Meter.Track className={styles.track}>
        <span className={styles.filled} />
        <span className={styles.rest} />
        <span className={styles.end} />
      </Meter.Track>
    </Meter.Root>
  );
}
