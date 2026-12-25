import type { ReactNode } from 'react';

import { Button } from '../button';

import styles from './save-actions.module.css';

/** State of an edited form and the keys that save it or drop the edits. */
export function SaveActions({
  dirty,
  saving,
  disabled,
  onSave,
  onDiscard,
}: {
  readonly dirty: boolean;
  readonly saving: boolean;
  /** The edits cannot be saved as they are. */
  readonly disabled: boolean;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
}): ReactNode {
  return (
    <>
      <span className={styles.state} role="status">
        {dirty ? 'Unsaved changes' : 'Saved'}
      </span>
      {dirty && <Button onClick={onDiscard}>Discard</Button>}
      <Button
        variant="primary"
        aria-keyshortcuts="Control+S Meta+S"
        disabled={!dirty || disabled || saving}
        onClick={onSave}
      >
        {saving ? 'Saving' : 'Save'}
      </Button>
    </>
  );
}
