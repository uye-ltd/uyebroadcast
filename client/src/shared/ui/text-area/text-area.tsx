import { Field as BaseField } from '@base-ui/react/field';
import type { ReactNode } from 'react';

import { Field } from '../field';
import type { FieldProps } from '../field';

import controls from '../field/field.module.css';
import styles from './text-area.module.css';

export interface TextAreaProps extends FieldProps {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly rows?: number | undefined;
  readonly maxLength?: number | undefined;
}

/** Several lines of text. */
export function TextArea({
  value,
  onValueChange,
  rows = 3,
  maxLength,
  ...field
}: TextAreaProps): ReactNode {
  return (
    <Field {...field}>
      <BaseField.Control
        value={value}
        onValueChange={onValueChange}
        className={`${controls.control} ${styles.area}`}
        render={<textarea rows={rows} maxLength={maxLength} />}
      />
    </Field>
  );
}
