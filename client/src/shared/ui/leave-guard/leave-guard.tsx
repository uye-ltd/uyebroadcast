import type { ReactNode } from 'react';

import { ConfirmDialog } from '../confirm-dialog';

/** Question before leaving a page with unsaved edits. */
export function LeaveGuard({
  open,
  onStay,
  onLeave,
}: {
  readonly open: boolean;
  readonly onStay: () => void;
  readonly onLeave: () => void;
}): ReactNode {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onStay();
        }
      }}
      title="Leave without saving?"
      description="Your unsaved changes will be lost."
      confirmLabel="Discard and leave"
      danger
      onConfirm={onLeave}
    />
  );
}
