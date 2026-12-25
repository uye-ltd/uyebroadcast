import { useState } from 'react';
import type { ReactNode } from 'react';

import { editableFrom } from '@/entities/day';
import type { Day } from '@/entities/day';
import { formatShortDate } from '@/shared/lib/time';
import { Button, Checkbox, Dialog, Notice } from '@/shared/ui';

import { dayErrorMessage } from '../model/messages';
import { useEditDay } from '../model/use-edit-day';
import type { EditDone } from '../model/use-edit-day';

import { AiringLines } from './placement-notes';

/** Asks before a day is drawn again: what stays and what is lost. */
export function RebuildDialog({
  day,
  channelTitle,
  minute,
  onClose,
  onDone,
}: {
  readonly day: Day;
  readonly channelTitle: string;
  readonly minute: number;
  readonly onClose: () => void;
  readonly onDone: (done: EditDone) => void;
}): ReactNode {
  const [keepManual, setKeepManual] = useState(true);
  const change = useEditDay();
  const first = editableFrom(minute);
  const manual = day.airings.filter((airing) => airing.manual && airing.start >= first);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title="Rebuild the day?"
      description={`${channelTitle}, ${formatShortDate(day.date)}. The programmes and episodes are drawn again by the current rules. This cannot be undone.`}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            disabled={change.isPending}
            onClick={() => {
              change.mutate(
                { day, edit: { type: 'rebuild', keepManual } },
                {
                  onSuccess: (done) => {
                    onDone(done);
                    onClose();
                  },
                },
              );
            }}
          >
            {change.isPending ? 'Rebuilding' : 'Rebuild'}
          </Button>
        </>
      }
    >
      {first > 0 && <p>What has begun or begins within a minute stays as it is.</p>}
      {manual.length > 0 && (
        <>
          <Checkbox
            label={`Keep what was changed by hand (${String(manual.length)})`}
            checked={keepManual}
            onCheckedChange={setKeepManual}
          />
          <Notice tone={keepManual ? 'info' : 'warning'}>
            <AiringLines
              title={
                keepManual
                  ? 'These stay. The rules do not fill a window that one of them touches.'
                  : 'These are lost, with the tracks changed in them.'
              }
              airings={manual}
            />
          </Notice>
        </>
      )}
      {change.isError && <Notice tone="danger">{dayErrorMessage(change.error)}</Notice>}
    </Dialog>
  );
}
