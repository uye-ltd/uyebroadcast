import type { ReactNode } from 'react';

import { addDays, daysBetween } from '@/shared/lib/time';
import { DateField, IconButton, SegmentedControl } from '@/shared/ui';

import styles from './day-schedule.module.css';

const NEAR = [
  { value: -1, label: 'Yesterday' },
  { value: 0, label: 'Today' },
  { value: 1, label: 'Tomorrow' },
];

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
        <DateField
          label="Date"
          hideLabel
          value={date}
          onValueChange={(next) => {
            // A day is always on the screen, so clearing the field changes nothing.
            if (next !== '') {
              onDate(next);
            }
          }}
        />
      </div>
    </div>
  );
}
