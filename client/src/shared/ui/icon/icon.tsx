import type { ReactNode } from 'react';

import styles from './icon.module.css';

// Square 16px drawings with 2px strokes, to match the display face.
const PATHS = {
  'arrow-down': 'M8 3v10M3.5 8.5 8 13l4.5-4.5',
  'arrow-up': 'M8 13V3M3.5 7.5 8 3l4.5 4.5',
  check: 'M3 8.5 6.5 12 13 4.5',
  'chevron-down': 'M4 6l4 4 4-4',
  'chevron-left': 'M10 4 6 8l4 4',
  'chevron-right': 'M6 4l4 4-4 4',
  close: 'M4 4l8 8M12 4l-8 8',
  copy: 'M6 6h7v7H6zM3 10V3h7',
  edit: 'M3 13h2.5L13 5.5 10.5 3 3 10.5z',
  lock: 'M4 7.5h8V13H4zM5.5 7V3h5v4',
  minus: 'M3.5 8h9',
  more: 'M3 8h.01M8 8h.01M13 8h.01',
  plus: 'M8 3.5v9M3.5 8h9',
  refresh: 'M13 3v4H9M12.5 9.5A5 5 0 1 1 12 5l1 2',
  search: 'M7 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8M10.5 10.5 13 13',
  play: 'M5 3.5 12.5 8 5 12.5z',
  pause: 'M5.5 3.5v9M10.5 3.5v9',
  previous: 'M4 3.5v9M12.5 3.5 6.5 8l6 4.5z',
  next: 'M12 3.5v9M3.5 3.5 9.5 8l-6 4.5z',
  warning: 'M8 3v6M8 12h.01',
  grip: 'M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01',
} as const;

export type IconName = keyof typeof PATHS;

/** Decorative icon; the control around it carries the name. */
export function Icon({ name }: { readonly name: IconName }): ReactNode {
  return (
    <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
