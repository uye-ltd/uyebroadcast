import type { ReactNode } from 'react';

import { Button } from '../button';
import type { ButtonProps } from '../button';
import { Icon } from '../icon';
import type { IconName } from '../icon';
import { Tooltip } from '../tooltip';

export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'square' | 'aria-label'> {
  readonly icon: IconName;
  /** Accessible name, also shown as the tooltip. */
  readonly label: string;
}

/** Key with an icon only. */
export function IconButton({ icon, label, ...props }: IconButtonProps): ReactNode {
  return (
    <Tooltip content={label}>
      <Button {...props} square aria-label={label}>
        <Icon name={icon} />
      </Button>
    </Tooltip>
  );
}
