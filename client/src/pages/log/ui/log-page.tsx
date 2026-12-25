import type { ReactNode } from 'react';

import { EmptyState, Page } from '@/shared/ui';

/** Tracks that have been on air. */
export function LogPage(): ReactNode {
  return (
    <Page title="Log">
      <EmptyState title="No aired tracks to show">
        The radio reports every track that it plays. Reported tracks are listed here with their time
        and channel.
      </EmptyState>
    </Page>
  );
}
