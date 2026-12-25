import { useState } from 'react';
import type { ReactNode } from 'react';

import { addDays, daysBetween, isDate } from '@/shared/lib/time';
import { IconButton, SegmentedControl, TextField } from '@/shared/ui';

import styles from './day-schedule.module.css';

const NEAR = [
  { value: -1, label: 'Yesterday' },
  { value: 0, label: 'Today' },
  { value: 1, label: 'Tomorrow' },
];

/** Lower years are only half of one that is being typed: 0002 on the way to 2026. */
const FIRST_DATE = '2000-01-01';

/** Follows the date on the screen, and lets another one be typed part by part. */
function DateField({
  date,
  onDate,
}: {
  readonly date: string;
  readonly onDate: (date: string) => void;
}): ReactNode {
  const [typed, setTyped] = useState({ on: date, text: date });
  return (
    <TextField
      label="Date"
      hideLabel
      type="date"
      value={typed.on === date ? typed.text : date}
      onValueChange={(text) => {
        const complete = isDate(text) && text >= FIRST_DATE;
        setTyped({ on: complete ? text : date, text });
        if (complete) {
          onDate(text);
        }
      }}
    />
  );
}

/** Keys for the days around today, a step at a time, and a field for any date. */
export function DayNavigation({
  date,
  today,
  onDate,
}: {
  readonly date: string;
  readonly today: string;
  readonly onDate: (date: string) => void;
}): ReactNode {
  return (
    <div className={styles.navigation}>
      <IconButton
        icon="chevron-left"
        label="Previous day"
        onClick={() => {
          onDate(addDays(date, -1));
        }}
      />
      <SegmentedControl
        label="Day"
        options={NEAR}
        value={daysBetween(today, date)}
        onValueChange={(days) => {
          onDate(addDays(today, days));
        }}
      />
      <IconButton
        icon="chevron-right"
        label="Next day"
        onClick={() => {
          onDate(addDays(date, 1));
        }}
      />
      <div className={styles.date}>
        <DateField date={date} onDate={onDate} />
      </div>
    </div>
  );
}
