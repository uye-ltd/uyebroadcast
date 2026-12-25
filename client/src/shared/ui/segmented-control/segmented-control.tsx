import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import type { ReactNode } from 'react';

import type { ButtonSize } from '../button';
import type { Option } from '../select';

import styles from './segmented-control.module.css';

export interface SegmentedControlProps<Value extends string | number> {
  /** Accessible name of the group. */
  readonly label: string;
  readonly options: readonly Option<Value>[];
  readonly value: Value;
  readonly onValueChange: (value: Value) => void;
  readonly size?: ButtonSize | undefined;
}

/** Bank of joined keys, one of which is always down: two to five short choices. */
export function SegmentedControl<Value extends string | number>({
  label,
  options,
  value,
  onValueChange,
  size = 'md',
}: SegmentedControlProps<Value>): ReactNode {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={onValueChange}
      className={styles.bank}
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          data-size={size}
          className={styles.key}
          nativeButton
          render={<button type="button" />}
        >
          {option.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
