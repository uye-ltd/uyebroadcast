import type { ReactNode } from 'react';

import type { Day } from '@/entities/day';
import type { Programme } from '@/entities/programme';
import { dayErrorMessage, useEditDay } from '@/features/edit-day';
import type { EditDone } from '@/features/edit-day';
import { Badge, Button } from '@/shared/ui';

import { lastEditOf } from '../model/last-edit';
import type { LastEdit } from '../model/last-edit';

import styles from './day-schedule.module.css';

function SentBadge({ sent }: { readonly sent: boolean }): ReactNode {
  return (
    <Badge tone={sent ? 'ok' : 'warning'}>
      {sent ? 'Sent to the radio' : 'Not sent yet: the day is not ready'}
    </Badge>
  );
}

/** The last change, whether the radio has it, and the key that takes it back. */
export function EditStatus({
  last,
  day,
  channelTitle,
  programmes,
  onUndone,
}: {
  readonly last: LastEdit;
  /** The day as it is now; absent when another date is on the screen. */
  readonly day: Day | null | undefined;
  readonly channelTitle: string;
  readonly programmes: readonly Programme[];
  readonly onUndone: (last: LastEdit) => void;
}): ReactNode {
  const change = useEditDay();
  // A later change, whoever made it, is not taken back.
  const current = day?.version === last.version ? day : null;
  const undo = (): void => {
    if (current && last.undo !== null) {
      const onSuccess = (done: EditDone): void => {
        onUndone(lastEditOf(done, programmes, last));
      };
      change.mutate({ day: current, edit: last.undo }, { onSuccess });
    }
  };
  return (
    <div className={styles.edit} role="status">
      <span className={styles.editText}>
        {channelTitle}: {last.text}.
      </span>
      <SentBadge sent={last.sent} />
      {current && last.undo !== null && (
        <Button size="sm" disabled={change.isPending} onClick={undo}>
          {change.isPending ? 'Undoing' : 'Undo'}
        </Button>
      )}
      {change.isError && (
        <span className={styles.off}>Not undone. {dayErrorMessage(change.error)}</span>
      )}
    </div>
  );
}
