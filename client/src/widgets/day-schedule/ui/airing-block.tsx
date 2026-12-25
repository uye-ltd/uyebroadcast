import { useRef } from 'react';
import type { ReactNode } from 'react';

import { episodeName, phaseOf } from '@/entities/day';
import type { Airing, Phase } from '@/entities/day';
import { colorTone } from '@/shared/lib/color';
import { formatDuration, formatTimeOfDay } from '@/shared/lib/time';
import { Badge, DayBlock, Icon } from '@/shared/ui';
import type { IconName } from '@/shared/ui';

import { useSwapDrag } from '../model/use-swap-drag';
import { blockName } from '../model/words';

import styles from './day-grid.module.css';

function Mark({ icon }: { readonly icon: IconName }): ReactNode {
  return (
    <span className={styles.mark}>
      <Icon name={icon} />
    </span>
  );
}

function PhaseMark({
  phase,
  onAir,
}: {
  readonly phase: Phase;
  readonly onAir: boolean;
}): ReactNode {
  if (phase === 'locked') {
    return (
      <span className={styles.locked}>
        <Icon name="lock" /> Locked
      </span>
    );
  }
  if (phase === 'live') {
    // The radio plays what it has; without this day that is something else.
    return onAir ? <Badge tone="live">On air</Badge> : <span>Planned now</span>;
  }
  return null;
}

function Marks({
  airing,
  phase,
  onAir,
  problem,
}: {
  readonly airing: Airing;
  readonly phase: Phase;
  readonly onAir: boolean;
  readonly problem: boolean;
}): ReactNode {
  return (
    <>
      {problem && <Mark icon="warning" />}
      {airing.outdated && phase !== 'past' && <Mark icon="refresh" />}
      {airing.manual && <Mark icon="edit" />}
      <PhaseMark phase={phase} onAir={onAir} />
    </>
  );
}

/** One airing in the column of its channel. */
export function AiringBlock({
  airing,
  minute,
  onAir,
  problem,
  readOnly,
  hourHeight,
  column,
  onOpen,
  onSwap,
}: {
  readonly airing: Airing;
  readonly minute: number;
  /** The radio has a version of this day. */
  readonly onAir: boolean;
  /** What is wrong with its tracks, in words. */
  readonly problem: string | null;
  readonly readOnly: boolean;
  readonly hourHeight: number;
  readonly column: string;
  readonly onOpen: () => void;
  /** Another airing was dropped on this one. */
  readonly onSwap: (droppedId: string) => void;
}): ReactNode {
  const block = useRef<HTMLButtonElement>(null);
  const phase = phaseOf(airing, minute);
  const enabled = phase === 'coming' && !readOnly;
  const drag = useSwapDrag(block, { column, id: airing.id, enabled }, onSwap);
  const tone = colorTone(airing.color);
  return (
    <DayBlock
      ref={block}
      name={blockName(airing, phase, problem)}
      time={formatTimeOfDay(airing.start)}
      hard={airing.startMode === 'hard'}
      lines={[
        { key: 'programme', text: airing.programmeTitle, strong: true },
        { key: 'episode', text: episodeName(airing) },
        {
          key: 'tracks',
          text: `${String(airing.trackCount)} tracks, ${formatDuration(airing.totalMs)}`,
        },
      ]}
      marks={<Marks airing={airing} phase={phase} onAir={onAir} problem={problem !== null} />}
      grounds={[{ key: 'ground', weight: 1, fill: phase === 'past' ? tone.past : tone.fill }]}
      stripe={tone.stripe}
      height={((airing.end - airing.start) / 60) * hourHeight}
      phase={phase === 'coming' ? undefined : phase}
      drag={drag}
      onOpen={onOpen}
    />
  );
}
