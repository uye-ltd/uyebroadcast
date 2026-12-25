import { useState } from 'react';
import type { ReactNode } from 'react';

import { dayName } from '@/entities/rule';
import type { DayRules } from '@/entities/rule';
import { getErrorMessage, getProblemCode } from '@/shared/api';
import { Button, ConfirmDialog, useToast } from '@/shared/ui';

import { useDeleteDate } from '../model/use-special-date';

/** Returns a special date to the weekly template, after a question. */
export function DeleteSpecialDate({
  channelId,
  rules,
  onDeleted,
}: {
  readonly channelId: number;
  readonly rules: DayRules;
  readonly onDeleted: () => void;
}): ReactNode {
  const [asking, setAsking] = useState(false);
  const remove = useDeleteDate(channelId);
  const toast = useToast();
  const name = dayName(rules.day);
  return (
    <>
      <Button
        variant="danger"
        size="sm"
        onClick={() => {
          setAsking(true);
        }}
      >
        Delete special date
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Delete the rules of ${name}?`}
        description="The date follows the weekly template again."
        confirmLabel="Delete"
        danger
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate(
            { date: String(rules.day), version: rules.version },
            {
              onSuccess: () => {
                toast({ title: 'Deleted' });
                onDeleted();
              },
              onError: (error) => {
                toast({
                  title: 'Could not delete',
                  description:
                    getProblemCode(error) === 'stale_version'
                      ? 'Someone else changed this date; check it and try again.'
                      : getErrorMessage(error),
                  danger: true,
                });
              },
              onSettled: () => {
                setAsking(false);
              },
            },
          );
        }}
      />
    </>
  );
}
