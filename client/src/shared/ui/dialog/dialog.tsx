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
  /** A panel at the side, for a longer form beside what it changes; `wide` for two columns. */
  readonly side?: boolean | 'wide' | undefined;
  /** The children are a `DialogPane` with keys of its own, for a panel with several views. */
  readonly panes?: boolean | undefined;
}

/** Content of a dialog and the keys under it. */
export function DialogPane({
  children,
  actions,
}: Pick<DialogProps, 'children' | 'actions'>): ReactNode {
  return (
    <>
      {children !== undefined && <div className={styles.body}>{children}</div>}
      {actions !== undefined && <div className={styles.actions}>{actions}</div>}
    </>
  );
}

const sizeOf = (side: boolean | 'wide'): string | undefined => {
  if (side === 'wide') {
    return 'side wide';
  }
  return side ? 'side' : undefined;
};

/** Modal window for a short form. It is controlled, so the opener keeps its state. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  actions,
  side = false,
  panes = false,
}: DialogProps): ReactNode {
  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className={styles.backdrop} />
        <BaseDialog.Popup className={styles.popup} data-size={sizeOf(side)}>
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
          {panes ? children : <DialogPane actions={actions}>{children}</DialogPane>}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
