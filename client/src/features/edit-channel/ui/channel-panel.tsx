import { useId, useState } from 'react';
import type { ReactNode } from 'react';

import { restartsStream } from '@/entities/channel';
import type { Channel, ChannelData } from '@/entities/channel';
import { getErrorMessage, getProblemCode } from '@/shared/api';
import { useDraft, useReportUnsaved, useSaveKey } from '@/shared/lib/draft';
import {
  Button,
  ConfirmDialog,
  ConflictNotice,
  Dialog,
  Notice,
  NumberField,
  SegmentedControl,
  TextField,
  useToast,
} from '@/shared/ui';

import { channelFormSchema, formOf } from '../model/channel-form';
import type { ChannelForm } from '../model/channel-form';
import { useSaveChannel } from '../model/use-channel-mutations';

import styles from './channel-panel.module.css';

const COLORS = [
  { value: 'blue', label: 'Blue' },
  { value: 'red', label: 'Red' },
] as const;

export interface ChannelPanelProps {
  /** Absent for a new channel. */
  readonly channel: Channel | null;
  /** Place of a new channel: after the others. */
  readonly nextOrder: number;
  readonly onClose: () => void;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

const blank = (sortOrder: number): ChannelData => ({
  title: '',
  slug: '',
  color: 'blue',
  crossfadeSeconds: 0,
  tags: [],
  sortOrder,
});

function Fields({
  values,
  isNew,
  errorOf,
  change,
}: {
  readonly values: ChannelForm;
  readonly isNew: boolean;
  readonly errorOf: (field: keyof ChannelForm) => string | undefined;
  readonly change: (next: Partial<ChannelForm>) => void;
}): ReactNode {
  return (
    <>
      <TextField
        label="Title"
        value={values.title}
        onValueChange={(title) => {
          change({ title });
        }}
        error={errorOf('title')}
        maxLength={200}
      />
      <TextField
        label="Slug"
        hint={
          isNew
            ? 'Short name in the stream address. Leave empty to make one from the title.'
            : 'Short name in the stream address.'
        }
        value={values.slug}
        onValueChange={(slug) => {
          change({ slug });
        }}
        error={errorOf('slug')}
        maxLength={64}
      />
      <div className={styles.color}>
        {/* The group has the same name for screen readers. */}
        <span className={styles.label} aria-hidden="true">
          Colour
        </span>
        <SegmentedControl
          label="Colour"
          options={COLORS}
          value={values.color}
          onValueChange={(color) => {
            change({ color });
          }}
        />
      </div>
      <NumberField
        label="Crossfade"
        unit="s"
        min={0}
        max={30}
        hint="0 is off. The radio fades at its own length; the seconds are used to count how long episodes last."
        value={values.crossfadeSeconds}
        onValueChange={(crossfadeSeconds) => {
          change({ crossfadeSeconds });
        }}
        error={errorOf('crossfadeSeconds')}
      />
      <TextField
        label="Tags"
        hint="Separated by commas."
        value={values.tags}
        onValueChange={(tags) => {
          change({ tags });
        }}
        error={errorOf('tags')}
      />
    </>
  );
}

/** A refused version shows as a conflict instead. */
const failureOf = (error: Error | null): string | null =>
  error === null || getProblemCode(error) === 'stale_version' ? null : getErrorMessage(error);

/** The unsaved edits of a channel, or of the one being created. */
/** A new channel may be saved as it is filled in; an old one only when something changed. */
const savable = (channel: Channel | null, dirty: boolean, blocked: boolean): boolean =>
  !blocked && (channel === null || dirty);

const savedMessage = (created: boolean, restarts: boolean) => ({
  title: created ? 'Channel created' : 'Saved',
  description: restarts ? 'The radio stream restarts.' : undefined,
});

/** The words for a field that is wrong, once a save has been tried. */
function errorsOf(parsed: ReturnType<typeof channelFormSchema.safeParse>, submitted: boolean) {
  return (field: keyof ChannelForm): string | undefined =>
    submitted ? parsed.error?.issues.find((issue) => issue.path[0] === field)?.message : undefined;
}

/** The unsaved edits of a channel, or of the one being created. */
function useChannelDraft(channel: Channel | null, nextOrder: number) {
  return useDraft(
    `draft:channel:${String(channel?.id ?? 'new')}`,
    formOf(channel ?? blank(nextOrder)),
    channel?.version ?? 0,
  );
}

function useChannelForm({ channel, nextOrder, onClose, onUnsaved }: ChannelPanelProps) {
  const draft = useChannelDraft(channel, nextOrder);
  const save = useSaveChannel(channel?.id ?? null);
  const toast = useToast();
  const [submitted, setSubmitted] = useState(false);
  const parsed = channelFormSchema.safeParse(draft.values);
  const conflict = draft.dirty && channel !== null && channel.version > draft.version;
  const restarts = channel === null || (parsed.success && restartsStream(channel, parsed.data));
  useReportUnsaved(draft.dirty, draft.discard, onUnsaved);
  const submit = (): void => {
    setSubmitted(true);
    if (!parsed.success || !savable(channel, draft.dirty, conflict || save.isPending)) {
      return;
    }
    save.mutate(
      { data: parsed.data, version: draft.version },
      {
        onSuccess: () => {
          draft.discard();
          toast(savedMessage(channel === null, restarts));
          onClose();
        },
      },
    );
  };
  useSaveKey(submit);
  const errorOf = errorsOf(parsed, submitted);
  return { draft, save, conflict, restarts, submit, errorOf, failure: failureOf(save.error) };
}

function Conflict({
  channel,
  state: { conflict, draft, save },
}: {
  readonly channel: Channel | null;
  readonly state: ReturnType<typeof useChannelForm>;
}): ReactNode {
  if (!conflict || channel === null) {
    return null;
  }
  return (
    <ConflictNotice
      onReload={() => {
        save.reset();
        draft.discard();
      }}
      onKeep={() => {
        save.reset();
        draft.moveTo(formOf(channel), channel.version);
      }}
    />
  );
}

/** The side panel of a new or an existing channel. */
export function ChannelPanel(props: ChannelPanelProps): ReactNode {
  const { channel, onClose } = props;
  const state = useChannelForm(props);
  const { draft, save, restarts, submit, errorOf, failure } = state;
  const isNew = channel === null;
  const [leaving, setLeaving] = useState(false);
  const form = useId();
  const close = (): void => {
    if (draft.dirty) {
      setLeaving(true);
    } else {
      onClose();
    }
  };
  return (
    <Dialog
      side
      open
      onOpenChange={(open) => {
        if (!open) {
          close();
        }
      }}
      title={channel?.title ?? 'New channel'}
      actions={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button variant="primary" type="submit" form={form} disabled={save.isPending}>
            {isNew ? 'Create channel' : 'Save'}
          </Button>
        </>
      }
    >
      <form
        id={form}
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Conflict channel={channel} state={state} />
        <Fields
          values={draft.values}
          isNew={isNew}
          errorOf={errorOf}
          change={(next) => {
            draft.change((values) => ({ ...values, ...next }));
          }}
        />
        {restarts && (isNew || draft.dirty) && (
          <Notice tone="warning">
            Saving this restarts the radio stream: every channel is silent for a few seconds.
          </Notice>
        )}
        {failure !== null && <Notice tone="danger">{failure}</Notice>}
      </form>
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title="Discard your changes?"
        description="Your unsaved changes will be lost."
        confirmLabel="Discard"
        danger
        onConfirm={() => {
          draft.discard();
          onClose();
        }}
      />
    </Dialog>
  );
}
