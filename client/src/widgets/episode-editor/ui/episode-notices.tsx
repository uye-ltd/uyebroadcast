import type { ReactNode } from 'react';

import { getErrorMessage, getProblemCode } from '@/shared/api';
import { ConflictNotice, Notice } from '@/shared/ui';

const MESSAGES: Partial<Record<string, string>> = {
  episode_number_taken:
    'The programme already has an episode with this number. Choose another one.',
  catalogue_unavailable:
    'The catalogue is unavailable, so the new tracks cannot be saved yet. Your edits are kept here; try again later, or remove the new tracks.',
  unknown_tracks: 'The catalogue no longer has some of the new tracks. Remove them and save again.',
  tracklist_too_long: 'An episode holds at most 1000 tracks.',
};

const failureOf = (error: Error): string | null => {
  const code = getProblemCode(error) ?? '';
  return code === 'stale_version' ? null : (MESSAGES[code] ?? getErrorMessage(error));
};

/** What stands between the edits and the server. */
export function EpisodeNotices({
  conflict,
  restored,
  error,
  demotion,
  onReload,
  onKeep,
}: {
  readonly conflict: boolean;
  readonly restored: boolean;
  /** Failure of the last save, while there are still edits to save. */
  readonly error: Error | null;
  /** Why saving will return a ready episode to draft. */
  readonly demotion: string | null;
  readonly onReload: () => void;
  readonly onKeep: () => void;
}): ReactNode {
  const failure = error === null ? null : failureOf(error);
  return (
    <>
      {conflict && <ConflictNotice onReload={onReload} onKeep={onKeep} />}
      {restored && (
        <Notice>Changes that were not saved last time are back. Save or discard them.</Notice>
      )}
      {failure !== null && <Notice tone="danger">{failure}</Notice>}
      {demotion !== null && (
        <Notice tone="warning">Saving will return this episode to draft. {demotion}</Notice>
      )}
    </>
  );
}
