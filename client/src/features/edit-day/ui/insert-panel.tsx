import { useState } from 'react';
import type { ReactNode } from 'react';

import type { Day } from '@/entities/day';
import type { Programme } from '@/entities/programme';
import { formatMinutes, MINUTES_IN_DAY } from '@/shared/lib/time';
import { Button, Dialog, Notice, TimeField } from '@/shared/ui';

import { placementOf } from '../model/consequences';
import type { Placement } from '../model/consequences';
import { dayErrorMessage } from '../model/messages';
import { useEditDay } from '../model/use-edit-day';
import type { EditDone } from '../model/use-edit-day';

import { EpisodeChoice } from './episode-choice';
import type { Choice } from './episode-choice';
import { AiringLines, EmptiedNote } from './placement-notes';

import styles from './edit-day.module.css';

/** Active programmes, those as long as the free time first. */
const inOrder = (programmes: readonly Programme[], room: number | null): readonly Programme[] =>
  programmes
    .filter(({ archived }) => !archived)
    .toSorted((a, b) => Number(b.durationMinutes === room) - Number(a.durationMinutes === room));

function hintOf(ordered: readonly Programme[], room: number | null): string | undefined {
  if (room === null) {
    return undefined;
  }
  const fitting = ordered.filter(({ durationMinutes }) => durationMinutes === room).length;
  return fitting === 0
    ? `Free time: ${formatMinutes(room)}. No programme is exactly that long.`
    : `Free time: ${formatMinutes(room)}. Programmes of that length come first.`;
}

function Consequences({ placement }: { readonly placement: Placement }): ReactNode {
  const { problem, displaced, emptied } = placement;
  if (problem !== null) {
    return <Notice tone="danger">{problem}</Notice>;
  }
  return (
    <>
      {displaced.length > 0 && (
        <Notice tone="warning">
          <AiringLines title="Takes the place of these, which are deleted:" airings={displaced} />
        </Notice>
      )}
      <EmptiedNote spans={emptied} />
    </>
  );
}

const keyLabel = (removed: number, pending: boolean): string => {
  if (pending) {
    return 'Adding';
  }
  return removed === 0 ? 'Add' : `Add and delete ${String(removed)}`;
};

export interface InsertPanelProps {
  readonly day: Day;
  readonly channelTitle: string;
  readonly minute: number;
  readonly start: number;
  /** Minutes of the hole it was opened on. */
  readonly room: number | null;
  readonly programmes: readonly Programme[];
  readonly airsAt: (episodeId: string) => string | null;
  readonly onClose: () => void;
  readonly onDone: (done: EditDone) => void;
}

/** The time and the episode being chosen, and what they would do to the day. */
function useInsert({ day, minute, start: opened, room, programmes }: InsertPanelProps) {
  const ordered = inOrder(programmes, room);
  const [start, setStart] = useState(opened);
  // Follows the length of the programme until it is typed.
  const [typedEnd, setTypedEnd] = useState<number | null>(null);
  const [choice, setChoice] = useState<Choice>({
    programmeId: ordered[0]?.id ?? null,
    episode: null,
  });
  const length = ordered.find(({ id }) => id === choice.programmeId)?.durationMinutes ?? 0;
  const end = typedEnd ?? Math.min(start + length, MINUTES_IN_DAY);
  return {
    ordered,
    start,
    end,
    setStart,
    setEnd: setTypedEnd,
    choice,
    setChoice,
    placement: placementOf(day, { start, end }, minute),
  };
}

/** The panel that puts an episode into a day: into a hole, or in place of other airings. */
export function InsertPanel(props: InsertPanelProps): ReactNode {
  const { day, room, onClose, onDone } = props;
  const { ordered, start, end, choice, placement, ...set } = useInsert(props);
  const change = useEditDay();
  const { episode } = choice;
  const add = (): void => {
    if (episode !== null) {
      const replaces = placement.displaced.map(({ id }) => id);
      const airing = { episodeId: episode.id, start, end, replaces };
      change.mutate(
        { day, edit: { type: 'insert', airing } },
        {
          onSuccess: (done) => {
            onDone(done);
            onClose();
          },
        },
      );
    }
  };
  return (
    <Dialog
      side
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title="New airing"
      description={props.channelTitle}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={episode === null || placement.problem !== null || change.isPending}
            onClick={add}
          >
            {keyLabel(placement.displaced.length, change.isPending)}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        {change.isError && <Notice tone="danger">{dayErrorMessage(change.error)}</Notice>}
        <div className={styles.fields}>
          <TimeField label="Starts, UTC" value={start} onValueChange={set.setStart} />
          <TimeField label="Ends" value={end} onValueChange={set.setEnd} />
        </div>
        <Consequences placement={placement} />
        <EpisodeChoice
          programmes={ordered}
          choice={choice}
          minutes={end - start}
          hint={hintOf(ordered, room)}
          airsAt={props.airsAt}
          onChange={set.setChoice}
        />
      </div>
    </Dialog>
  );
}
