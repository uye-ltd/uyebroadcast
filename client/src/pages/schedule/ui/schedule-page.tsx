import { Link, useBlocker } from '@tanstack/react-router';
import { useRef } from 'react';
import type { ReactNode } from 'react';

import { LeaveGuard } from '@/shared/ui';
import { DaySchedule } from '@/widgets/day-schedule';
import type { ScheduleSelection } from '@/widgets/day-schedule';

/** The day of every channel. */
export function SchedulePage({
  selection,
  onSelect,
}: {
  readonly selection: ScheduleSelection;
  readonly onSelect: (selection: ScheduleSelection) => void;
}): ReactNode {
  const unsaved = useRef<(() => void) | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: () => unsaved.current !== null,
    enableBeforeUnload: () => unsaved.current !== null,
    withResolver: true,
  });
  return (
    <>
      <DaySchedule
        selection={selection}
        onSelect={onSelect}
        renderEpisodeLink={(params, text) => (
          <Link to="/programmes/$programmeId/episodes/$episodeId" params={params}>
            {text}
          </Link>
        )}
        onUnsaved={(discard) => {
          unsaved.current = discard;
        }}
      />
      <LeaveGuard
        open={blocker.status === 'blocked'}
        onStay={() => blocker.reset?.()}
        onLeave={() => {
          unsaved.current?.();
          blocker.proceed?.();
        }}
      />
    </>
  );
}
