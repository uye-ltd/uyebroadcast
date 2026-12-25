import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import { episodeQueries, useEpisodeRepository } from '@/entities/episode';
import type { Programme } from '@/entities/programme';
import type { PickMode } from '@/entities/rule';
import { formatMinutes } from '@/shared/lib/time';
import { Combobox, IconButton, NumberField, Select } from '@/shared/ui';

import { addOption, lengthOf, removeOption, sharesState, totalWeight } from '../model/window-form';
import type { OptionForm } from '../model/window-form';

import styles from './window-panel.module.css';

const PICKS: readonly { value: PickMode; label: string }[] = [
  { value: 'random', label: 'A random episode' },
  { value: 'in_order', label: 'Episodes in order' },
  { value: 'newest', label: 'The newest episode' },
];

function AddProgramme({
  options,
  programmes,
  room,
  onAdd,
}: {
  readonly options: readonly OptionForm[];
  readonly programmes: readonly Programme[];
  /** Minutes free at the start time; programmes that fit come first. */
  readonly room: number | null;
  readonly onAdd: (programmeId: string) => void;
}): ReactNode {
  const [text, setText] = useState('');
  const length = lengthOf(options, programmes);
  const free = programmes.filter(
    (programme) =>
      !programme.archived && options.every((option) => option.programmeId !== programme.id),
  );
  const matching = free.filter(
    (programme) => length === null || programme.durationMinutes === length,
  );
  const fits = (programme: Programme): number =>
    room !== null && programme.durationMinutes > room ? 1 : 0;
  const suggestions = matching
    .filter((programme) => programme.title.toLowerCase().includes(text.trim().toLowerCase()))
    .toSorted((a, b) => fits(a) - fits(b))
    .map((programme) => ({
      value: programme.id,
      label: programme.title,
      hint: formatMinutes(programme.durationMinutes),
    }));
  const others = free.length - matching.length;
  return (
    <Combobox
      label="Add a programme"
      placeholder="Type a title"
      value={null}
      suggestions={suggestions}
      onSearch={setText}
      onValueChange={(chosen) => {
        if (chosen !== null) {
          setText('');
          onAdd(chosen.value);
        }
      }}
      emptyMessage="No programme to add"
      hint={
        length === null || others === 0
          ? 'The window is as long as its programme.'
          : `Only ${formatMinutes(length)} programmes can share this window; ${String(others)} of another length are left out.`
      }
    />
  );
}

function Share({
  option,
  programme,
  ready,
  onChange,
  onRemove,
}: {
  readonly option: OptionForm;
  readonly programme: Programme | undefined;
  readonly ready: boolean;
  readonly onChange: (next: Partial<OptionForm>) => void;
  readonly onRemove: () => void;
}): ReactNode {
  const title = programme?.title ?? 'Unknown programme';
  return (
    <li
      className={styles.share}
      style={{ '--stripe': programme?.color } as CSSProperties}
      aria-label={title}
    >
      <div className={styles.shareHead}>
        <span className={styles.shareTitle}>{title}</span>
        <IconButton size="sm" icon="close" label={`Remove ${title}`} onClick={onRemove} />
      </div>
      {!ready && (
        <p className={styles.warning}>
          No ready episodes yet: it is left out of the draw until one is ready.
        </p>
      )}
      {programme?.archived === true && (
        <p className={styles.warning}>This programme is archived.</p>
      )}
      <div className={styles.shareFields}>
        <NumberField
          label="Share"
          unit="%"
          min={1}
          max={100}
          value={option.weight}
          onValueChange={(weight) => {
            onChange({ weight });
          }}
        />
        <Select
          label="Plays"
          options={PICKS}
          value={option.pick}
          onValueChange={(pick) => {
            onChange({ pick });
          }}
        />
        <NumberField
          label="No repeat for"
          unit="days"
          min={0}
          max={3650}
          value={option.restDays}
          onValueChange={(restDays) => {
            onChange({ restDays });
          }}
        />
      </div>
    </li>
  );
}

/** The programmes of a window with their chances. */
export function ProgrammeShares({
  options,
  programmes,
  room,
  onChange,
}: {
  readonly options: readonly OptionForm[];
  readonly programmes: readonly Programme[];
  readonly room: number | null;
  readonly onChange: (options: readonly OptionForm[]) => void;
}): ReactNode {
  const repository = useEpisodeRepository();
  const ready = useQueries({
    queries: options.map((option) => episodeQueries.hasReady(repository, option.programmeId)),
  });
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>Programmes</legend>
      {options.length > 0 && (
        <ul className={styles.shares}>
          {options.map((option, index) => (
            <Share
              key={option.programmeId}
              option={option}
              programme={programmes.find((item) => item.id === option.programmeId)}
              ready={ready[index]?.data !== false}
              onChange={(next) => {
                onChange(options.map((item) => (item === option ? { ...item, ...next } : item)));
              }}
              onRemove={() => {
                onChange(removeOption(options, option.programmeId));
              }}
            />
          ))}
        </ul>
      )}
      {options.length > 0 && (
        <p
          className={styles.total}
          data-off={totalWeight(options) !== 100 || undefined}
          role="status"
        >
          {sharesState(options)}
        </p>
      )}
      <AddProgramme
        options={options}
        programmes={programmes}
        room={room}
        onAdd={(id) => {
          onChange(addOption(options, id));
        }}
      />
    </fieldset>
  );
}
