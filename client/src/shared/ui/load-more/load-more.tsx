import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { Button } from '../button';

import styles from './load-more.module.css';

export interface LoadMoreProps {
  /** Whether there is a next page. */
  readonly more: boolean;
  readonly loading: boolean;
  readonly onMore: () => void;
}

/** End of a paged list: loads the next page when scrolled into view, or on the key. */
export function LoadMore({ more, loading, onMore }: LoadMoreProps): ReactNode {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = end.current;
    if (element === null || loading) {
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        onMore();
      }
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [loading, more, onMore]);
  if (!more) {
    return null;
  }
  return (
    <div ref={end} className={styles.root}>
      <Button size="sm" disabled={loading} focusableWhenDisabled onClick={onMore}>
        {loading ? 'Loading' : 'Load more'}
      </Button>
    </div>
  );
}
