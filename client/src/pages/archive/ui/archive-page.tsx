import type { ReactNode } from 'react';

import { EmptyState, Page } from '@/shared/ui';

/** Days that are over. */
export function ArchivePage(): ReactNode {
  return (
    <Page title="Archive">
      <EmptyState title="No past days to show">
        A day moves here when it is over, as it was planned.
      </EmptyState>
    </Page>
  );
}
