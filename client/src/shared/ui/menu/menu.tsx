import { Menu as BaseMenu } from '@base-ui/react/menu';
import type { ReactElement, ReactNode } from 'react';

import { Icon } from '../icon';
import type { IconName } from '../icon';

import lists from '../popup-list/popup-list.module.css';
import styles from './menu.module.css';

/** One action of a menu. */
export interface MenuAction {
  readonly label: string;
  readonly onSelect: () => void;
  readonly icon?: IconName | undefined;
  readonly disabled?: boolean | undefined;
  /** Red; irreversible actions go last. */
  readonly danger?: boolean | undefined;
}

export interface MenuProps {
  /** Button that opens the menu. */
  readonly trigger: ReactElement;
  readonly actions: readonly MenuAction[];
  /** Line above the actions. */
  readonly header?: ReactNode;
  readonly side?: 'top' | 'bottom' | undefined;
}

/** Actions that do not deserve a key of their own. */
export function Menu({ trigger, actions, header, side = 'bottom' }: MenuProps): ReactNode {
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger render={trigger} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner side={side} align="start" sideOffset={6} className={lists.positioner}>
          <BaseMenu.Popup className={lists.popup}>
            {header !== undefined && <div className={styles.header}>{header}</div>}
            <div className={lists.list}>
              {actions.map(({ label, onSelect, icon, disabled = false, danger = false }) => (
                <BaseMenu.Item
                  key={label}
                  disabled={disabled}
                  onClick={onSelect}
                  className={`${lists.item} ${danger ? styles.danger : ''}`}
                >
                  {icon !== undefined && <Icon name={icon} />}
                  {label}
                </BaseMenu.Item>
              ))}
            </div>
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}
