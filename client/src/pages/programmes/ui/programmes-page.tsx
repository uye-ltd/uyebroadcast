import type { ReactNode } from 'react';

import { EmptyState, Page } from '@/shared/ui';

/** All programmes of the station. */
export function ProgrammesPage(): ReactNode {
  return (
    <Page title="Programmes">
      <EmptyState title="No programmes to show">
        A programme has a fixed length, a colour, and episodes. Each episode is a tracklist that
        fills that length.
      </EmptyState>
    </Page>
  );
}
