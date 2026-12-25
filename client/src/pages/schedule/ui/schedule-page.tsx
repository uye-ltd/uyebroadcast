import type { ReactNode } from 'react';

import styles from './schedule-page.module.css';

/** The schedule of the channels; a placeholder for now. */
export function SchedulePage(): ReactNode {
  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Schedule</h1>
      <p>Nothing is scheduled here yet.</p>
    </section>
  );
}
