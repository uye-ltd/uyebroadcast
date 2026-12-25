import { Select as BaseSelect } from '@base-ui/react/select';
import type { ReactNode } from 'react';

import { Field } from '../field';
import type { FieldProps } from '../field';
import { Icon } from '../icon';

import controls from '../field/field.module.css';
import lists from '../popup-list/popup-list.module.css';
import styles from './select.module.css';

/** One choice of a list. */
export interface Option<Value extends string | number = string> {
  readonly value: Value;
  readonly label: string;
}

export interface SelectProps<Value extends string | number> extends FieldProps {
  readonly options: readonly Option<Value>[];
  readonly value: Value | null;
  readonly onValueChange: (value: Value) => void;
  readonly placeholder?: string | undefined;
}

/** Choice from a short list; use `Combobox` when it needs a search. */
export function Select<Value extends string | number>({
  options,
  value,
  onValueChange,
  placeholder = 'Choose',
  ...field
}: SelectProps<Value>): ReactNode {
  return (
    <Field {...field} nativeLabel={false}>
      <BaseSelect.Root
        // A modal list hides the page from assistive technology while its controls stay focusable.
        modal={false}
        items={options}
        value={value}
        onValueChange={(next) => {
          if (next !== null) {
            onValueChange(next);
          }
        }}
      >
        <BaseSelect.Trigger className={`${controls.control} ${styles.trigger}`}>
          <BaseSelect.Value className={styles.value} placeholder={placeholder} />
          <Icon name="chevron-down" />
        </BaseSelect.Trigger>
        <BaseSelect.Portal>
          <BaseSelect.Positioner
            className={lists.positioner}
            sideOffset={4}
            alignItemWithTrigger={false}
          >
            <BaseSelect.Popup className={lists.popup}>
              <BaseSelect.List className={lists.list}>
                {options.map((option) => (
                  <BaseSelect.Item key={option.value} value={option.value} className={lists.item}>
                    <BaseSelect.ItemText className={lists.itemText}>
                      {option.label}
                    </BaseSelect.ItemText>
                    <BaseSelect.ItemIndicator>
                      <Icon name="check" />
                    </BaseSelect.ItemIndicator>
                  </BaseSelect.Item>
                ))}
              </BaseSelect.List>
            </BaseSelect.Popup>
          </BaseSelect.Positioner>
        </BaseSelect.Portal>
      </BaseSelect.Root>
    </Field>
  );
}
