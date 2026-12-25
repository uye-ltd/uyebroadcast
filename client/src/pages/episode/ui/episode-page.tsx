import { Link, useBlocker } from '@tanstack/react-router';
import { useRef } from 'react';
import type { ReactNode } from 'react';

import { LeaveGuard } from '@/shared/ui';
import { EpisodeEditor } from '@/widgets/episode-editor';

/** The editor of an episode; leaving with unsaved edits asks first. */
export function EpisodePage({ episodeId }: { readonly episodeId: string }): ReactNode {
  const unsaved = useRef<(() => void) | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: () => unsaved.current !== null,
    enableBeforeUnload: () => unsaved.current !== null,
    withResolver: true,
  });
  return (
    <>
      <EpisodeEditor
        key={episodeId}
        episodeId={episodeId}
        onUnsaved={(discard) => {
          unsaved.current = discard;
        }}
        renderProgrammeLink={(programme) => (
          <Link to="/programmes/$programmeId" params={{ programmeId: programme.id }}>
            {programme.title}
          </Link>
        )}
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
