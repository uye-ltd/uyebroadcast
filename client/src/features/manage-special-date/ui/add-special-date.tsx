import { useState } from 'react';
import type { ReactNode } from 'react';

import { getErrorMessage } from '@/shared/api';
import { Button, Notice, TextField } from '@/shared/ui';

import { useCreateDate } from '../model/use-special-date';

import styles from './special-date.module.css';

/** Gives a date its own rules, starting as a copy of its weekday. */
export function AddSpecialDate({
  channelId,
  today,
  onCreated,
}: {
  readonly channelId: number;
  /** `YYYY-MM-DD`; earlier dates are not offered. */
  readonly today: string;
  readonly onCreated: (date: string) => void;
}): ReactNode {
  const [date, setDate] = useState('');
  const create = useCreateDate(channelId);
  return (
    <form
      className={styles.add}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (date >= today && !create.isPending) {
          create.mutate(date, {
            onSuccess: () => {
              setDate('');
              onCreated(date);
            },
          });
        }
      }}
    >
      <div className={styles.date}>
        <TextField
          label="Date"
          type="date"
          min={today}
          value={date}
          onValueChange={setDate}
          hint="It starts as a copy of that weekday and then replaces the whole day."
        />
      </div>
      <span className={styles.submit}>
        <Button type="submit" disabled={date < today || create.isPending}>
          Add special date
        </Button>
      </span>
      {create.isError && <Notice tone="danger">{getErrorMessage(create.error)}</Notice>}
    </form>
  );
}
