import { NumberField as BaseNumberField } from '@base-ui/react/number-field';
import type { ReactNode } from 'react';

import { Field } from '../field';
import type { FieldProps } from '../field';

import controls from '../field/field.module.css';
import styles from './number-field.module.css';

export interface NumberFieldProps extends FieldProps {
  readonly value: number | null;
  readonly onValueChange: (value: number | null) => void;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly step?: number | undefined;
  /** Shown after the number, such as `min` or `%`. */
  readonly unit?: string | undefined;
}

/** Number changed by typing or with the arrow keys. */
export function NumberField({
  value,
  onValueChange,
  min,
  max,
  step = 1,
  unit,
  ...field
}: NumberFieldProps): ReactNode {
  return (
    <Field {...field}>
      <BaseNumberField.Root
        value={value}
        onValueChange={onValueChange}
        min={min}
        max={max}
        step={step}
      >
        <BaseNumberField.Group className={styles.group}>
          <BaseNumberField.Input className={`${controls.control} ${styles.input}`} />
          {unit !== undefined && <span className={styles.unit}>{unit}</span>}
        </BaseNumberField.Group>
      </BaseNumberField.Root>
    </Field>
  );
}
