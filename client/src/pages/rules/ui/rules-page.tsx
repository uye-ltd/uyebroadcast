import type { ReactNode } from 'react';

import { EmptyState, Page } from '@/shared/ui';

/** What each channel plays through the week and on special dates. */
export function RulesPage(): ReactNode {
  return (
    <Page title="Rules">
      <EmptyState title="No rules to show">
        Rules say which programmes may air in each window of the week, and how likely each of them
        is. A special date replaces the whole day.
      </EmptyState>
    </Page>
  );
}
