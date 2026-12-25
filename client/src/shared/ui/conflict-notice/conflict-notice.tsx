import type { ReactNode } from 'react';

import { Button } from '../button';
import { Notice } from '../notice';

/** Someone else saved the object while it was being edited; neither side is dropped unasked. */
export function ConflictNotice({
  onReload,
  onKeep,
}: {
  /** Shows the saved state and drops the unsaved edits. */
  readonly onReload: () => void;
  /** Keeps the edits, so that the next save writes them over the saved state. */
  readonly onKeep: () => void;
}): ReactNode {
  return (
    <Notice
      tone="danger"
      actions={
        <>
          <Button size="sm" onClick={onReload}>
            Reload and drop my edits
          </Button>
          <Button size="sm" onClick={onKeep}>
            Keep my edits
          </Button>
        </>
      }
    >
      Someone else changed this while you were editing. Your edits are still here and are not saved.
      If you keep them, saving replaces the other changes.
    </Notice>
  );
}
