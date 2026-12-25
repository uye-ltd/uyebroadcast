import { Link, useBlocker, useNavigate } from '@tanstack/react-router';
import { useRef } from 'react';
import type { ReactNode } from 'react';

import { LeaveGuard } from '@/shared/ui';
import { ProgrammeEditor } from '@/widgets/programme-editor';
import { ProgrammeEpisodes } from '@/widgets/programme-episodes';

/** A programme and its episodes; leaving with unsaved edits asks first. */
export function ProgrammePage({ programmeId }: { readonly programmeId: string }): ReactNode {
  const navigate = useNavigate();
  const unsaved = useRef<(() => void) | null>(null);
  const blocker = useBlocker({
    shouldBlockFn: () => unsaved.current !== null,
    enableBeforeUnload: () => unsaved.current !== null,
    withResolver: true,
  });
  const openEpisode = (episodeId: string): void => {
    void navigate({
      to: '/programmes/$programmeId/episodes/$episodeId',
      params: { programmeId, episodeId },
    });
  };
  return (
    <>
      <ProgrammeEditor
        key={programmeId}
        programmeId={programmeId}
        onUnsaved={(discard) => {
          unsaved.current = discard;
        }}
        onDeleted={() => {
          unsaved.current = null;
          void navigate({ to: '/programmes' });
        }}
        episodes={
          <ProgrammeEpisodes
            programmeId={programmeId}
            onCreated={openEpisode}
            renderLink={(episode) => (
              <Link
                to="/programmes/$programmeId/episodes/$episodeId"
                params={{ programmeId, episodeId: episode.id }}
              >
                {episode.title ?? `Episode ${String(episode.number)}`}
              </Link>
            )}
          />
        }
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
