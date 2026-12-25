import type { ReactNode } from 'react';

import { EmptyState, Page } from '@/shared/ui';

/** Channels of the radio. */
export function ChannelsPage(): ReactNode {
  return (
    <Page title="Channels">
      <EmptyState title="No channels to show">
        A channel is one stream of the radio. Each one has its own rules and its own day.
      </EmptyState>
    </Page>
  );
}
