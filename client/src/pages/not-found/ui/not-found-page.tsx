import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { Page } from '@/shared/ui';

import styles from './not-found-page.module.css';

/** Shown for unknown URLs. */
export function NotFoundPage(): ReactNode {
  return (
    <Page title="Page not found">
      <p>
        Nothing lives at this address.{' '}
        <Link to="/" className={styles.link}>
          Open the schedule
        </Link>
      </p>
    </Page>
  );
}
