import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import type { PlayFilters } from '@/entities/aired';
import { Page } from '@/shared/ui';
import { AiredLog } from '@/widgets/aired-log';

/** Tracks that have been on air. */
export function LogPage({
  filters,
  onFilters,
}: {
  readonly filters: PlayFilters;
  readonly onFilters: (filters: PlayFilters) => void;
}): ReactNode {
  return (
    <Page title="Log" actions={<span>Times are UTC</span>}>
      <AiredLog
        filters={filters}
        onFilters={onFilters}
        renderAiringLink={(search, text) => (
          <Link to="/" search={search}>
            {text}
          </Link>
        )}
        renderTrackLink={(track, label, text) => (
          <Link to="/log" search={(previous) => ({ ...previous, track })} aria-label={label}>
            {text}
          </Link>
        )}
      />
    </Page>
  );
}
