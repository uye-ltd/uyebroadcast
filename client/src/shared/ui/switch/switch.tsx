import { Switch as BaseSwitch } from '@base-ui/react/switch';
import type { ReactNode } from 'react';

import styles from './switch.module.css';

export interface SwitchProps {
  readonly label: ReactNode;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly disabled?: boolean | undefined;
}

/** Setting that takes effect at once. */
export function Switch({
  label,
  checked,
  onCheckedChange,
  disabled = false,
}: SwitchProps): ReactNode {
  return (
    <label className={styles.label}>
      <BaseSwitch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className={styles.track}
      >
        <BaseSwitch.Thumb className={styles.thumb} />
      </BaseSwitch.Root>
      {label}
    </label>
  );
}
