import type { ReactNode } from 'react';

import { EmptyState, Page } from '@/shared/ui';

/** The day of every channel. */
export function SchedulePage(): ReactNode {
  return (
    <Page title="Schedule">
      <EmptyState title="No days to show">
        A day is built from the rules of each channel, from 00:00 to 24:00 UTC. Once there is one,
        its programmes appear here, one column per channel.
      </EmptyState>
    </Page>
  );
}
