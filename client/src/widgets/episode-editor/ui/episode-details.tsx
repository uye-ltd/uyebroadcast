import type { ReactNode } from 'react';

import { CoverField } from '@/features/upload-cover';
import { NumberField, TextArea, TextField } from '@/shared/ui';

import type { EpisodeValues } from '../model/episode-draft';

import styles from './episode-editor.module.css';

/** Number, title, description, and cover, closed until needed. */
export function EpisodeDetails({
  values,
  onChange,
}: {
  readonly values: EpisodeValues;
  readonly onChange: (change: Partial<EpisodeValues>) => void;
}): ReactNode {
  return (
    <details>
      <summary className={styles.summary}>Number, title, description, cover</summary>
      <div className={styles.fields}>
        <CoverField
          coverId={values.coverId}
          onChange={(coverId) => {
            onChange({ coverId });
          }}
        />
        <div className={styles.column}>
          <div className={styles.number}>
            <NumberField
              label="Number"
              min={1}
              value={values.number}
              error={values.number === null ? 'Give the episode a number.' : undefined}
              onValueChange={(number) => {
                onChange({ number });
              }}
            />
          </div>
          <TextField
            label="Title"
            value={values.title}
            maxLength={200}
            onValueChange={(title) => {
              onChange({ title });
            }}
          />
          <TextArea
            label="Description"
            value={values.description}
            maxLength={5000}
            onValueChange={(description) => {
              onChange({ description });
            }}
          />
        </div>
      </div>
    </details>
  );
}
