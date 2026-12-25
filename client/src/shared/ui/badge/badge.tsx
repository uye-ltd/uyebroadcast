import type { ReactNode } from 'react';

import styles from './badge.module.css';

export type BadgeTone = 'neutral' | 'ok' | 'warning' | 'danger' | 'info' | 'live';

export interface BadgeProps {
  readonly tone?: BadgeTone | undefined;
  /** The state in words; the lamp only repeats it. */
  readonly children: ReactNode;
}

/** State of an object: a lamp and a word. */
export function Badge({ tone = 'neutral', children }: BadgeProps): ReactNode {
  return (
    <span className={styles.badge} data-tone={tone}>
      <span className={styles.lamp} aria-hidden="true" />
      {children}
    </span>
  );
}
