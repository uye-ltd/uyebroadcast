import { useState } from 'react';
import type { ReactNode } from 'react';

import {
  Button,
  ConfirmDialog,
  Dialog,
  Menu,
  Popover,
  Tabs,
  TextField,
  useToast,
} from '@/shared/ui';

import { KitSection } from './kit-section';

const nothing = (): void => undefined;

/** Windows, menus, messages, and tabs. */
export function OverlaySamples(): ReactNode {
  const [dialog, setDialog] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const showToast = useToast();
  return (
    <>
      <KitSection title="Windows and messages">
        <Button
          onClick={() => {
            setDialog(true);
          }}
        >
          Dialog
        </Button>
        <Dialog
          open={dialog}
          onOpenChange={setDialog}
          title="New programme"
          description="The length cannot be changed once a rule uses the programme."
          actions={
            <Button
              variant="primary"
              onClick={() => {
                setDialog(false);
              }}
            >
              Create
            </Button>
          }
        >
          <TextField label="Title" />
        </Dialog>
        <Button
          onClick={() => {
            setConfirm(true);
          }}
        >
          Confirmation
        </Button>
        <ConfirmDialog
          open={confirm}
          onOpenChange={setConfirm}
          title="Delete the episode?"
          description="Its tracklist will be lost. Days that already have a copy keep it."
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            setConfirm(false);
            showToast({ title: 'Deleted', action: { label: 'Undo', onSelect: nothing } });
          }}
        />
        <Popover trigger={<Button>Popover</Button>} title="Late hours">
          <p>21:00 to 22:30, episode 12.</p>
          <Button size="sm">Replace</Button>
        </Popover>
        <Menu
          trigger={<Button>Menu</Button>}
          header="Late hours"
          actions={[
            { label: 'Replace', icon: 'refresh', onSelect: nothing },
            { label: 'Move', icon: 'edit', onSelect: nothing, disabled: true },
            { label: 'Delete', icon: 'close', onSelect: nothing, danger: true },
          ]}
        />
        <Button
          onClick={() => {
            showToast({
              title: 'Could not save the day',
              description: 'Someone else changed it. Reload and try again.',
              danger: true,
            });
          }}
        >
          Failure message
        </Button>
      </KitSection>
      <KitSection title="Tabs">
        <Tabs
          label="Rules"
          items={[
            { value: 'week', label: 'Week', content: 'Windows that repeat every week.' },
            { value: 'dates', label: 'Special dates', content: 'Dates with a day of their own.' },
          ]}
        />
      </KitSection>
    </>
  );
}
