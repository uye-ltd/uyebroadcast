import { Button as BaseButton } from '@base-ui/react/button';
import type { ComponentProps, ReactNode } from 'react';

import styles from './button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'quiet';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends Omit<ComponentProps<typeof BaseButton>, 'className'> {
  /** A wheat, grey, or red key, or text without a key. At most one wheat key per view. */
  readonly variant?: ButtonVariant | undefined;
  readonly size?: ButtonSize | undefined;
  /** As wide as it is high, for a single icon. */
  readonly square?: boolean | undefined;
}

/** Key that runs an action. */
export function Button({
  variant = 'secondary',
  size = 'md',
  square = false,
  type = 'button',
  ...props
}: ButtonProps): ReactNode {
  return (
    <BaseButton
      {...props}
      type={type}
      data-variant={variant}
      data-size={size}
      data-square={square || undefined}
      className={styles.button}
    />
  );
}
