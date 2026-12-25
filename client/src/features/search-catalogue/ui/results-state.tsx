import type { ReactNode } from 'react';

import { getErrorMessage, getProblemCode } from '@/shared/api';
import { ErrorState, Spinner } from '@/shared/ui';

import styles from './track-picker.module.css';

const failure = (error: unknown): { readonly title: string; readonly message: string } =>
  getProblemCode(error) === 'catalogue_unavailable'
    ? {
        title: 'The catalogue is unavailable',
        message:
          'The tracklist still works: you can reorder, remove, and save. Adding tracks needs the catalogue.',
      }
    : { title: 'Could not search the catalogue', message: getErrorMessage(error) };

/** Loading, failure, and nothing found, around the results of a search. */
export function ResultsState({
  error,
  pending,
  empty,
  onRetry,
  children,
}: {
  readonly error: Error | null;
  readonly pending: boolean;
  readonly empty: boolean;
  readonly onRetry: () => void;
  readonly children: ReactNode;
}): ReactNode {
  if (error !== null) {
    return <ErrorState {...failure(error)} onRetry={onRetry} />;
  }
  if (pending) {
    return <Spinner label="Searching" />;
  }
  return empty ? (
    <p className={styles.nothing} role="status">
      Nothing found. Try fewer words or clear the filters.
    </p>
  ) : (
    children
  );
}
