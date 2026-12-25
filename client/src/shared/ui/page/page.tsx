import type { ReactNode } from 'react';

import styles from './page.module.css';

export interface PageProps {
  readonly title: string;
  /** Controls of the whole page, at the end of its bar. */
  readonly actions?: ReactNode;
  /** Starts the content right under the bar, for a view with a header of its own. */
  readonly flush?: boolean | undefined;
  readonly children: ReactNode;
}

/** Screen of the application: a bar with the title and controls, and the content below. */
export function Page({ title, actions, flush = false, children }: PageProps): ReactNode {
  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <h1 className={styles.title}>{title}</h1>
        {actions !== undefined && <div className={styles.actions}>{actions}</div>}
      </header>
      <div className={styles.body} data-flush={flush || undefined}>
        {children}
      </div>
    </div>
  );
}
