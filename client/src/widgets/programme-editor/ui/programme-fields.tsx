import type { ReactNode } from 'react';

import { START_MODE_HINTS } from '@/entities/programme';
import type { ProgrammeData } from '@/entities/programme';
import { CoverField } from '@/features/upload-cover';
import { ColorPicker, NumberField, SegmentedControl, TextArea, TextField } from '@/shared/ui';

import styles from './programme-editor.module.css';

const START_MODES = [
  { value: 'soft', label: 'Soft start' },
  { value: 'hard', label: 'Hard start' },
] as const;

/** Form of the editable fields of a programme. */
export function ProgrammeFields({
  values,
  onChange,
}: {
  readonly values: ProgrammeData;
  readonly onChange: (change: Partial<ProgrammeData>) => void;
}): ReactNode {
  return (
    <div className={styles.fields}>
      <CoverField
        coverId={values.coverId}
        onChange={(coverId) => {
          onChange({ coverId });
        }}
      />
      <div className={styles.column}>
        <TextField
          label="Title"
          value={values.title}
          maxLength={200}
          error={values.title.trim() === '' ? 'A programme needs a title.' : undefined}
          onValueChange={(title) => {
            onChange({ title });
          }}
        />
        <TextField
          label="Slug"
          hint="Short name in files and addresses: Latin letters, digits, and dashes."
          value={values.slug}
          maxLength={64}
          onValueChange={(slug) => {
            onChange({ slug });
          }}
        />
        <TextArea
          label="Description"
          value={values.description}
          maxLength={5000}
          rows={4}
          onValueChange={(description) => {
            onChange({ description });
          }}
        />
        <ColorPicker
          label="Colour"
          value={values.color}
          onValueChange={(color) => {
            onChange({ color });
          }}
        />
        <NumberField
          label="Length"
          unit="min"
          min={1}
          max={1440}
          value={values.durationMinutes || null}
          error={values.durationMinutes === 0 ? 'Give a length in minutes.' : undefined}
          onValueChange={(durationMinutes) => {
            onChange({ durationMinutes: durationMinutes ?? 0 });
          }}
        />
        <div className={styles.start}>
          <SegmentedControl
            label="Start"
            options={START_MODES}
            value={values.startMode}
            onValueChange={(startMode) => {
              onChange({ startMode });
            }}
          />
          <p className={styles.hint}>{START_MODE_HINTS[values.startMode]}</p>
        </div>
      </div>
    </div>
  );
}
