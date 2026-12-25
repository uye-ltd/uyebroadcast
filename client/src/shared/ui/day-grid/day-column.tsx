import type { CSSProperties, ReactNode } from 'react';

import type { Span } from '@/shared/lib/time';

import styles from './day-grid.module.css';

/** One day of 24 hours as an ordered list, so it is read in time order; holds `DaySlot`s. */
export function DayColumn({
  label,
  className = '',
  children,
}: {
  readonly label: string;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <ol className={`${styles.column} ${className}`} aria-label={label}>
      {children}
    </ol>
  );
}

/** A part of a `DayColumn`, placed and sized by its time. `gap` hatches time that nothing fills, `past` if nothing can any more. */
export function DaySlot({
  start,
  end,
  gap = false,
  children,
}: Span & {
  readonly gap?: boolean | 'past' | undefined;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <li
      className={styles.slot}
      data-gap={gap || undefined}
      style={{ '--start': start, '--minutes': end - start } as CSSProperties}
    >
      {children}
    </li>
  );
}
