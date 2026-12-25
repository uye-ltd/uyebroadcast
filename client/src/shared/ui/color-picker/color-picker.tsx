import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import type { CSSProperties, ReactNode } from 'react';

import { COLOR_PALETTE } from '@/shared/lib/color';

import { Field } from '../field';
import type { FieldProps } from '../field';
import { Icon } from '../icon';

import styles from './color-picker.module.css';

export interface ColorPickerProps extends FieldProps {
  /** Color as `#rrggbb`. */
  readonly value: string;
  readonly onValueChange: (value: string) => void;
}

const isOffered = (value: string): boolean =>
  COLOR_PALETTE.some((color) => color.value === value.toLowerCase());

/** Choice from the palette; a color from outside it stays among the swatches while it is chosen. */
export function ColorPicker({ value, onValueChange, ...field }: ColorPickerProps): ReactNode {
  const colors = isOffered(value)
    ? COLOR_PALETTE
    : [...COLOR_PALETTE, { value: value.toLowerCase(), label: `Custom ${value}` }];
  return (
    <Field {...field} nativeLabel={false}>
      <RadioGroup
        value={value.toLowerCase()}
        onValueChange={onValueChange}
        className={styles.group}
      >
        {colors.map((color) => (
          <Radio.Root
            key={color.value}
            value={color.value}
            aria-label={color.label}
            title={color.label}
            className={styles.swatch}
            nativeButton
            render={<button type="button" />}
            style={{ '--swatch': color.value } as CSSProperties}
          >
            <Radio.Indicator className={styles.indicator}>
              <Icon name="check" />
            </Radio.Indicator>
          </Radio.Root>
        ))}
      </RadioGroup>
    </Field>
  );
}
