import { Link, useBlocker } from '@tanstack/react-router';
import { useRef } from 'react';
import type { ReactNode } from 'react';

import { LeaveGuard } from '@/shared/ui';
import { WeekRules } from '@/widgets/week-rules';
import type { RulesSelection } from '@/widgets/week-rules';

/** What each channel plays through the week and on special dates. */
export function RulesPage({
  selection,
  onSelect,
}: {
  readonly selection: RulesSelection;
  readonly onSelect: (selection: RulesSelection) => void;
}): ReactNode {
  const unsaved = useRef<(() => void) | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: () => unsaved.current !== null,
    enableBeforeUnload: () => unsaved.current !== null,
    withResolver: true,
  });
  return (
    <>
      <WeekRules
        selection={selection}
        onSelect={onSelect}
        renderScheduleLink={(day, text) => (
          <Link to="/" search={day}>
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
