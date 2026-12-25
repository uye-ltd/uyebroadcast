import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import type { ReactNode } from 'react';

import { Button } from '../button';
import { Icon } from '../icon';

import styles from './dialog.module.css';

export interface DialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
  /** Keys at the bottom, the main one last. */
  readonly actions?: ReactNode;
  /** A panel at the side, for a longer form beside what it changes. */
  readonly side?: boolean | undefined;
}

/** Modal window for a short form. It is controlled, so the opener keeps its state. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  actions,
  side = false,
}: DialogProps): ReactNode {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={styles.backdrop} />
        <BaseDialog.Popup className={styles.popup} data-size={side ? 'side' : undefined}>
          <div className={styles.header}>
            <BaseDialog.Title className={styles.title}>{title}</BaseDialog.Title>
            <BaseDialog.Close
              render={
                <Button variant="quiet" size="sm" square aria-label="Close">
                  <Icon name="close" />
                </Button>
              }
            />
          </div>
          {description !== undefined && (
            <BaseDialog.Description className={styles.description}>
              {description}
            </BaseDialog.Description>
          )}
          {children !== undefined && <div className={styles.body}>{children}</div>}
          {actions !== undefined && <div className={styles.actions}>{actions}</div>}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
