import type { ReactNode } from 'react';

import { VisuallyHidden } from '../visually-hidden';

import styles from './skeleton.module.css';

export interface SkeletonProps {
  /** What is loading, for assistive technology. */
  readonly label: string;
  readonly rows?: number | undefined;
}

/** Rows that hold the place of a list while it loads. */
export function Skeleton({ label, rows = 5 }: SkeletonProps): ReactNode {
  return (
    <div role="status" className={styles.root}>
      <VisuallyHidden>{label}</VisuallyHidden>
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className={styles.row} />
      ))}
    </div>
  );
}
