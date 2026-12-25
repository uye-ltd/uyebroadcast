import { useState } from 'react';
import type { ReactNode } from 'react';

import { isDate } from '@/shared/lib/time';

import type { FieldProps } from '../field';
import { TextField } from '../text-field';

/** Lower years are only half of one that is being typed: 0002 on the way to 2026. */
const FIRST_DATE = '2000-01-01';

export interface DateFieldProps extends Pick<FieldProps, 'label' | 'hideLabel' | 'error'> {
  /** `YYYY-MM-DD`, or empty. */
  readonly value: string;
  /** Called with a whole date, or with `''` once the field is cleared. */
  readonly onValueChange: (date: string) => void;
}

/** A date that follows its value and can be typed part by part. */
export function DateField({ value, onValueChange, ...field }: DateFieldProps): ReactNode {
  const [typed, setTyped] = useState({ on: value, text: value });
  return (
    <TextField
      {...field}
      type="date"
      value={typed.on === value ? typed.text : value}
      onValueChange={(text) => {
        const complete = text === '' || (isDate(text) && text >= FIRST_DATE);
        // A cleared field stays empty even if the owner of the value keeps the date.
        setTyped({ on: complete && text !== '' ? text : value, text });
        if (complete) {
          onValueChange(text);
        }
      }}
    />
  );
}
