import { useState } from 'react';
import type { ReactNode } from 'react';

import type { Programme } from '@/entities/programme';
import { getErrorMessage, getProblemCode } from '@/shared/api';
import { Button, ConfirmDialog, Notice } from '@/shared/ui';

import { useRetireProgramme } from '../model/use-retire-programme';

import styles from './retire-programme.module.css';

const REFUSALS: Partial<Record<string, string>> = {
  programme_has_episodes:
    'This programme has episodes, so it cannot be deleted. Archive it instead: nothing is lost.',
  programme_in_use:
    'The rules still use this programme. Remove it from them to delete it, or archive it.',
  stale_version:
    'Someone else changed this programme meanwhile. Look at it again, then delete it if you still want to.',
};

const refusal = (error: unknown): string =>
  REFUSALS[getProblemCode(error) ?? ''] ?? getErrorMessage(error);

/** Keys that take a programme out of use: archive, restore, delete. */
export function RetireProgramme({
  programme,
  onDeleted,
}: {
  readonly programme: Programme;
  readonly onDeleted: () => void;
}): ReactNode {
  const [asking, setAsking] = useState(false);
  const { archive, remove } = useRetireProgramme(programme, onDeleted);
  const failure = remove.error ?? archive.error;
  return (
    <section className={styles.root} aria-label="Archive or delete">
      <p className={styles.text}>
        {programme.archived
          ? 'Archived: it is hidden from the list and no new days pick it.'
          : 'Archiving hides the programme and keeps its episodes.'}
      </p>
      {failure !== null && <Notice tone="danger">{refusal(failure)}</Notice>}
      <div className={styles.keys}>
        <Button
          disabled={archive.isPending}
          onClick={() => {
            remove.reset();
            archive.mutate(!programme.archived);
          }}
        >
          {programme.archived ? 'Unarchive' : 'Archive'}
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            setAsking(true);
          }}
        >
          Delete
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Delete the programme?"
        description={`“${programme.title}” will be gone for good.`}
        confirmLabel="Delete"
        danger
        pending={remove.isPending}
        onConfirm={() => {
          archive.reset();
          remove.mutate(undefined, {
            onSettled: () => {
              setAsking(false);
            },
          });
        }}
      />
    </section>
  );
}
