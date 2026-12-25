import { Field as BaseField } from '@base-ui/react/field';
import { useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

import { formatTimeOfDay, MINUTES_IN_DAY, parseTimeOfDay } from '@/shared/lib/time';

import { Field } from '../field';
import type { FieldProps } from '../field';

import controls from '../field/field.module.css';
import styles from './time-field.module.css';

export interface TimeFieldProps extends FieldProps {
  /** Minutes from midnight; 1440 is the end of the day, `24:00`. */
  readonly value: number;
  readonly onValueChange: (value: number) => void;
  /** Minutes that an arrow key adds or takes. */
  readonly step?: number | undefined;
}

const STEPS: Readonly<Record<string, number>> = { ArrowUp: 1, ArrowDown: -1 };

/** Time of day typed as `21:30` or `2130`, or changed with the arrow keys. */
export function TimeField({
  value,
  onValueChange,
  step = 5,
  error,
  ...field
}: TimeFieldProps): ReactNode {
  // What is being typed; the value changes on Enter and on leaving the field.
  const [draft, setDraft] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);

  const commit = (): void => {
    if (draft === null) {
      return;
    }
    const minutes = parseTimeOfDay(draft);
    setRejected(minutes === null);
    if (minutes !== null) {
      setDraft(null);
      onValueChange(minutes);
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Enter') {
      commit();
    }
    const direction = STEPS[event.key];
    if (direction !== undefined) {
      event.preventDefault();
      setDraft(null);
      setRejected(false);
      // From 21:07 the next step of 5 is 21:10, not 21:12.
      const next =
        direction > 0
          ? Math.floor(value / step) * step + step
          : Math.ceil(value / step) * step - step;
      onValueChange(Math.min(MINUTES_IN_DAY, Math.max(0, next)));
    }
  };

  return (
    <Field {...field} error={rejected ? 'Use a time like 21:30' : error}>
      <BaseField.Control
        value={draft ?? formatTimeOfDay(value)}
        onValueChange={setDraft}
        onBlur={commit}
        onKeyDown={onKeyDown}
        inputMode="numeric"
        autoComplete="off"
        className={`${controls.control} ${styles.input}`}
      />
    </Field>
  );
}
