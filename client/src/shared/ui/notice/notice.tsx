import type { ReactNode } from 'react';

import styles from './notice.module.css';

export type NoticeTone = 'info' | 'warning' | 'danger';

export interface NoticeProps {
  readonly tone?: NoticeTone | undefined;
  /** What happened and what to do. */
  readonly children: ReactNode;
  /** Keys that do it. */
  readonly actions?: ReactNode;
}

/** Message that stays in its place until its cause is gone; a failure interrupts a screen reader. */
export function Notice({ tone = 'info', children, actions }: NoticeProps): ReactNode {
  return (
    <div className={styles.root} data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'}>
      <div className={styles.text}>{children}</div>
      {actions !== undefined && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}
