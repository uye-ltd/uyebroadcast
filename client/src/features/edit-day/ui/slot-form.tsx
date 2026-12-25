import { useId } from 'react';
import type { ReactNode } from 'react';

import { episodeName } from '@/entities/day';
import type { Airing, Day, Slot, StartMode } from '@/entities/day';
import { NOISE_LIMIT_MS } from '@/entities/episode';
import { useDraft, useReportUnsaved, useSaveKey } from '@/shared/lib/draft';
import { formatDuration, formatTimeOfDay } from '@/shared/lib/time';
import { Button, ConflictNotice, Notice, SegmentedControl, TimeField } from '@/shared/ui';

import { placementOf } from '../model/consequences';
import type { Placement } from '../model/consequences';

import { EmptiedNote } from './placement-notes';

import styles from './edit-day.module.css';

const MODES: readonly { readonly value: StartMode; readonly label: string }[] = [
  { value: 'soft', label: 'Soft start' },
  { value: 'hard', label: 'Hard start' },
];
const HINTS: Record<StartMode, string> = {
  soft: 'Starts when the one before has finished its last track.',
  hard: 'Starts exactly on time and cuts off whatever is playing.',
};

const slotOf = ({ start, end, startMode }: Airing): Slot => ({ start, end, startMode });

const refusalOf = ({ problem, displaced }: Placement): string | null => {
  const [first] = displaced;
  return problem === null && first !== undefined
    ? `Runs into ${formatTimeOfDay(first.start)} ${first.programmeTitle} ${episodeName(first)}. Move or delete that one first.`
    : problem;
};

function Consequences({
  airing,
  slot,
  placement,
}: {
  readonly airing: Airing;
  readonly slot: Slot;
  readonly placement: Placement;
}): ReactNode {
  const refusal = refusalOf(placement);
  if (refusal !== null) {
    return <Notice tone="danger">{refusal}</Notice>;
  }
  const short = (slot.end - slot.start) * 60_000 - airing.totalMs;
  return (
    <>
      <EmptiedNote spans={placement.emptied} />
      {short > NOISE_LIMIT_MS && (
        <Notice tone="warning">
          The tracks are {formatDuration(short)} short of this time. The day does not go on air
          until you add some.
        </Notice>
      )}
    </>
  );
}

export interface SlotFormProps {
  readonly day: Day;
  readonly airing: Airing;
  /** The minute of the day it is now. */
  readonly minute: number;
  /** Too late to save; what was typed stays. */
  readonly locked: boolean;
  readonly pending: boolean;
  readonly onSave: (slot: Slot) => void;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

function useSlotDraft({ day, airing, minute, locked, pending, onSave, onUnsaved }: SlotFormProps) {
  const server = slotOf(airing);
  const draft = useDraft(`draft:slot:${airing.id}`, server, day.version);
  useReportUnsaved(draft.dirty, draft.discard, onUnsaved);
  const { values: slot, base } = draft;
  const conflict = draft.dirty && JSON.stringify(base) !== JSON.stringify(server);
  const placement = placementOf(day, slot, minute, airing.id);
  const savable = draft.dirty && !conflict && !locked && !pending && refusalOf(placement) === null;
  const save = (): void => {
    if (savable) {
      onSave(slot);
    }
  };
  useSaveKey(save);
  return {
    draft,
    slot,
    conflict,
    placement,
    savable,
    save,
    keep: () => {
      draft.moveTo(server, day.version);
    },
    change: (next: Partial<Slot>): void => {
      draft.change((current) => ({ ...current, ...next }));
    },
  };
}

/** Start, end, and start mode of an airing, typed as numbers. */
export function SlotForm(props: SlotFormProps): ReactNode {
  const { draft, slot, conflict, placement, savable, save, keep, change } = useSlotDraft(props);
  const headingId = useId();
  return (
    <form
      className={styles.group}
      aria-labelledby={headingId}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <h3 id={headingId} className={styles.legend}>
        Time
      </h3>
      <div className={styles.fields}>
        <TimeField
          label="Starts, UTC"
          value={slot.start}
          onValueChange={(start) => {
            change({ start });
          }}
        />
        <TimeField
          label="Ends"
          value={slot.end}
          onValueChange={(end) => {
            change({ end });
          }}
        />
        <SegmentedControl
          label="Start mode"
          options={MODES}
          value={slot.startMode}
          onValueChange={(startMode) => {
            change({ startMode });
          }}
        />
      </div>
      <p className={styles.hint}>{HINTS[slot.startMode]}</p>
      {conflict && <ConflictNotice onReload={draft.discard} onKeep={keep} />}
      {draft.dirty && !conflict && !props.locked && (
        <Consequences airing={props.airing} slot={slot} placement={placement} />
      )}
      {draft.dirty && (
        <div className={styles.keys}>
          <Button size="sm" type="submit" disabled={!savable}>
            Save the time
          </Button>
          <Button size="sm" variant="quiet" onClick={draft.discard}>
            Discard
          </Button>
        </div>
      )}
    </form>
  );
}
