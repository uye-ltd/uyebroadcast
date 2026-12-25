import { useState } from 'react';
import type { ReactNode } from 'react';

import { dayName } from '@/entities/rule';
import type { DayId, DayRules } from '@/entities/rule';
import { getErrorMessage, getProblemCode } from '@/shared/api';
import { Button, Checkbox, Dialog, Notice, useToast } from '@/shared/ui';

import { useCopyDay } from '../model/use-copy-day';

import styles from './copy-day-dialog.module.css';

/** Chooses the weekdays that get the windows of `from`. */
export function CopyDayDialog({
  channelId,
  from,
  week,
  onClose,
  onCopied,
}: {
  readonly channelId: number;
  readonly from: DayRules;
  readonly week: readonly DayRules[];
  readonly onClose: () => void;
  readonly onCopied: (days: readonly DayId[]) => void;
}): ReactNode {
  const others = week.filter(({ day }) => day !== from.day);
  const [chosen, setChosen] = useState<readonly DayId[]>([]);
  const copy = useCopyDay(channelId);
  const toast = useToast();
  const replaced = others.filter(({ day, windows }) => chosen.includes(day) && windows.length > 0);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title={`Copy ${dayName(from.day)} to`}
      description="The chosen days get exactly these windows. What they have now is replaced."
      actions={
        <>
          <Button
            onClick={() => {
              setChosen(others.map(({ day }) => day));
            }}
          >
            All other days
          </Button>
          <Button
            variant="primary"
            disabled={chosen.length === 0 || copy.isPending}
            onClick={() => {
              copy.mutate(
                { from, to: others.filter(({ day }) => chosen.includes(day)) },
                {
                  onSuccess: () => {
                    toast({ title: 'Copied' });
                    onCopied(chosen);
                    onClose();
                  },
                },
              );
            }}
          >
            Copy
          </Button>
        </>
      }
    >
      <div className={styles.days}>
        {others.map(({ day }) => (
          <Checkbox
            key={day}
            label={dayName(day)}
            checked={chosen.includes(day)}
            onCheckedChange={(checked) => {
              setChosen(checked ? [...chosen, day] : chosen.filter((other) => other !== day));
            }}
          />
        ))}
      </div>
      {replaced.length > 0 && (
        <Notice tone="warning">
          Replaces the windows of {replaced.map(({ day }) => dayName(day)).join(', ')}.
        </Notice>
      )}
      {copy.isError && (
        <Notice tone="danger">
          Nothing was copied.{' '}
          {getProblemCode(copy.error) === 'stale_version'
            ? 'Someone else changed the week; check it and copy again.'
            : getErrorMessage(copy.error)}
        </Notice>
      )}
    </Dialog>
  );
}
