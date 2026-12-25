import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';

import { programmeQueries, START_MODE_HINTS, useProgrammeRepository } from '@/entities/programme';
import type { StartMode } from '@/entities/programme';
import { getErrorMessage } from '@/shared/api';
import { Button, ColorPicker, Dialog, NumberField, SegmentedControl, TextField } from '@/shared/ui';

import { newProgrammeSchema } from '../model/new-programme';
import { nextColor } from '../model/next-color';
import { useCreateProgramme } from '../model/use-create-programme';

import styles from './create-programme-button.module.css';

const START_MODES = [
  { value: 'soft', label: 'Soft start' },
  { value: 'hard', label: 'Hard start' },
] as const;

function NewProgrammeForm({
  id,
  onCreated,
  onPending,
}: {
  readonly id: string;
  readonly onCreated: (programmeId: string) => void;
  readonly onPending: (pending: boolean) => void;
}): ReactNode {
  const [title, setTitle] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<number | null>(60);
  const [chosenColor, setChosenColor] = useState<string | null>(null);
  const [startMode, setStartMode] = useState<StartMode>('soft');
  const [submitted, setSubmitted] = useState(false);
  const programmes = useQuery(programmeQueries.all(useProgrammeRepository()));
  const color =
    chosenColor ?? nextColor(programmes.data?.map((programme) => programme.color) ?? []);
  const create = useCreateProgramme(onCreated);
  const parsed = newProgrammeSchema.safeParse({ title, durationMinutes });
  const errorOf = (field: string): string | undefined =>
    submitted ? parsed.error?.issues.find((issue) => issue.path[0] === field)?.message : undefined;
  return (
    <form
      id={id}
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (parsed.success && !create.isPending) {
          onPending(true);
          create.mutate(
            { ...parsed.data, color, startMode, slug: '', description: '', coverId: null },
            {
              onError: () => {
                onPending(false);
              },
            },
          );
        }
      }}
    >
      <TextField
        label="Title"
        value={title}
        onValueChange={setTitle}
        error={errorOf('title')}
        maxLength={200}
        autoFocus // eslint-disable-line jsx-a11y/no-autofocus -- the first field of a dialog the user just opened
      />
      <NumberField
        label="Length"
        unit="min"
        min={1}
        max={1440}
        value={durationMinutes}
        onValueChange={setDurationMinutes}
        error={errorOf('durationMinutes')}
      />
      <ColorPicker label="Colour" value={color} onValueChange={setChosenColor} />
      <div className={styles.start}>
        <SegmentedControl
          label="Start"
          options={START_MODES}
          value={startMode}
          onValueChange={setStartMode}
        />
        <p className={styles.hint}>{START_MODE_HINTS[startMode]}</p>
      </div>
      {create.isError && (
        <p role="alert" className={styles.error}>
          {getErrorMessage(create.error)}
        </p>
      )}
    </form>
  );
}

/** Key that opens the form of a new programme. */
export function CreateProgrammeButton({
  onCreated,
}: {
  readonly onCreated: (programmeId: string) => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const form = useId();
  return (
    <>
      <Button
        variant="primary"
        onClick={() => {
          setPending(false);
          setOpen(true);
        }}
      >
        New programme
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="New programme"
        actions={
          <Button variant="primary" type="submit" form={form} disabled={pending}>
            Create programme
          </Button>
        }
      >
        <NewProgrammeForm id={form} onCreated={onCreated} onPending={setPending} />
      </Dialog>
    </>
  );
}
