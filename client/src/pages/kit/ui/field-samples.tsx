import { useState } from 'react';
import type { ReactNode } from 'react';

import {
  ColorPicker,
  Combobox,
  DateField,
  NumberField,
  Select,
  TextArea,
  TextField,
  TimeField,
} from '@/shared/ui';
import type { Suggestion } from '@/shared/ui';

import { KitSection } from './kit-section';

import styles from './kit-page.module.css';

const ARTISTS: readonly Suggestion[] = [
  { value: 'a1', label: 'DJ Healer', hint: '34 tracks' },
  { value: 'a2', label: 'DJ Metatron', hint: '21 tracks' },
  { value: 'a3', label: 'Молчат Дома', hint: '40 tracks' },
];

const PICKS = [
  { value: 'random', label: 'Random' },
  { value: 'in_order', label: 'In order' },
  { value: 'newest', label: 'Newest' },
];

/** Labelled fields. */
export function FieldSamples(): ReactNode {
  const [description, setDescription] = useState('');
  const [minutes, setMinutes] = useState<number | null>(60);
  const [date, setDate] = useState('2026-12-25');
  const [start, setStart] = useState(21 * 60 + 30);
  const [pick, setPick] = useState('random');
  const [artist, setArtist] = useState<Suggestion | null>(null);
  const [query, setQuery] = useState('');
  const [color, setColor] = useState('#6b9efd');
  return (
    <KitSection title="Fields">
      <div className={styles.fields}>
        <TextField label="Title" defaultValue="Ночной эфир" />
        <TextField label="Slug" defaultValue="Night air" error="Use a-z, 0-9, and hyphens" />
        <NumberField
          label="Length"
          unit="min"
          min={15}
          max={1440}
          step={15}
          value={minutes}
          onValueChange={setMinutes}
        />
        <DateField label="Date" value={date} onValueChange={setDate} />
        <TimeField label="Starts at, UTC" value={start} onValueChange={setStart} />
        <Select label="Episode" options={PICKS} value={pick} onValueChange={setPick} />
        <Combobox
          label="Artist"
          placeholder="Name"
          suggestions={ARTISTS.filter(({ label }) =>
            label.toLowerCase().includes(query.toLowerCase()),
          )}
          onSearch={setQuery}
          value={artist}
          onValueChange={setArtist}
        />
      </div>
      <div className={styles.fields}>
        <TextArea
          label="Description"
          hint="Shown to listeners"
          value={description}
          onValueChange={setDescription}
        />
      </div>
      <ColorPicker label="Colour" value={color} onValueChange={setColor} />
    </KitSection>
  );
}
