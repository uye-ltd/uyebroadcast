import type { ReactNode } from 'react';

import styles from './no-access-page.module.css';

/** Shown to a signed-in account without access. */
export function NoAccessPage(): ReactNode {
  return (
    <section className={styles.page}>
      <h1 className={styles.title}>No access</h1>
      <p>Your account has no access to this application.</p>
    </section>
  );
}
