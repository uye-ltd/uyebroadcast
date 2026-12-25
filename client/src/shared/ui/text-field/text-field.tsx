import { Field as BaseField } from '@base-ui/react/field';
import type { ComponentProps, ReactNode } from 'react';

import { Field } from '../field';
import type { FieldProps } from '../field';

import controls from '../field/field.module.css';

export interface TextFieldProps
  extends FieldProps, Omit<ComponentProps<typeof BaseField.Control>, 'className' | 'disabled'> {}

/** One line of text. */
export function TextField({
  label,
  hideLabel,
  hint,
  error,
  disabled,
  type = 'text',
  ...props
}: TextFieldProps): ReactNode {
  return (
    <Field label={label} hideLabel={hideLabel} hint={hint} error={error} disabled={disabled}>
      <BaseField.Control {...props} type={type} className={controls.control} />
    </Field>
  );
}
