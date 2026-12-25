import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { Page } from '@/shared/ui';
import { ArchiveCalendar } from '@/widgets/archive-calendar';

/** Days that are over. */
export function ArchivePage(): ReactNode {
  return (
    <Page title="Archive">
      <ArchiveCalendar
        renderDayLink={(date, { label, className, children }) => (
          <Link to="/" search={{ date }} className={className} aria-label={label}>
            {children}
          </Link>
        )}
      />
    </Page>
  );
}
