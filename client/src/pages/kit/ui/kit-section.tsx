import { useId } from 'react';
import type { ReactNode } from 'react';

import styles from './kit-section.module.css';

/** Titled group of samples. */
export function KitSection({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactNode {
  const id = useId();
  return (
    <section aria-labelledby={id} className={styles.section}>
      <h2 id={id} className={styles.title}>
        {title}
      </h2>
      <div className={styles.samples}>{children}</div>
    </section>
  );
}
