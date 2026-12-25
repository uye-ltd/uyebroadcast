import type { CSSProperties, ReactNode } from 'react';

import { colorTone } from '@/shared/lib/color';
import { formatTimeOfDay } from '@/shared/lib/time';
import { Badge, Button, Icon, VisuallyHidden } from '@/shared/ui';
import type { IconName } from '@/shared/ui';

import type { SampleBlock } from '../model/sample-day';

import styles from './day-block.module.css';

type Phase = 'past' | 'live' | 'locked' | 'coming';

// The radio prepares the next track ahead of time, so an airing locks before it starts.
const LOCK_MINUTES = 1;

function phaseOf(block: SampleBlock, now: number): Phase {
  if (block.start + block.minutes <= now) {
    return 'past';
  }
  if (block.start <= now) {
    return 'live';
  }
  return block.start - now <= LOCK_MINUTES ? 'locked' : 'coming';
}

const placeOf = ({ start, minutes }: SampleBlock): CSSProperties =>
  ({ '--start': start, '--minutes': minutes }) as CSSProperties;

/** How much of a block its height can show. */
function detailOf(height: number): 'bar' | 'line' | 'short' | 'full' {
  if (height < 16) {
    return 'bar';
  }
  if (height < 40) {
    return 'line';
  }
  return height < 150 ? 'short' : 'full';
}

function Gap({ block }: { readonly block: SampleBlock }): ReactNode {
  const { start, minutes } = block;
  return (
    <li className={styles.gap} style={placeOf(block)}>
      <span className={styles.plate}>
        {formatTimeOfDay(start)} to {formatTimeOfDay(start + minutes)}, no ready episode
        <Button size="sm">Fill</Button>
      </span>
    </li>
  );
}

function Mark({ icon, label }: { readonly icon: IconName; readonly label: string }): ReactNode {
  return (
    <span title={label} className={styles.mark}>
      <Icon name={icon} />
      <VisuallyHidden>{label}</VisuallyHidden>
    </span>
  );
}

function Marks({
  block,
  phase,
}: {
  readonly block: SampleBlock;
  readonly phase: Phase;
}): ReactNode {
  return (
    <span className={styles.marks}>
      {block.edited === true && <Mark icon="edit" label="Edited by hand" />}
      {block.outdated === true && <Mark icon="refresh" label="The episode has changed since" />}
      {phase === 'locked' && <Mark icon="lock" label="Starts in a minute, cannot be changed" />}
      {phase === 'live' && <Badge tone="live">On air</Badge>}
    </span>
  );
}

function StartTime({ time, hard }: { readonly time: string; readonly hard: boolean }): ReactNode {
  return (
    <span className={styles.time} data-hard={hard}>
      {time}
      {hard && <VisuallyHidden> hard start</VisuallyHidden>}
    </span>
  );
}

function Tracks({ titles = [] }: { readonly titles?: readonly string[] | undefined }): ReactNode {
  return (
    <ul className={styles.tracks}>
      {titles.map((title) => (
        <li key={title}>{title}</li>
      ))}
    </ul>
  );
}

/** One airing, or a gap that keeps the day off the air. */
export function DayBlock({
  block,
  now,
  hourHeight,
}: {
  readonly block: SampleBlock;
  readonly now: number;
  readonly hourHeight: number;
}): ReactNode {
  const { programme, start, minutes } = block;
  const time = formatTimeOfDay(start);
  if (programme === undefined) {
    return <Gap block={block} />;
  }
  const phase = phaseOf(block, now);
  const detail = detailOf((minutes / 60) * hourHeight);
  const tone = colorTone(programme.color);
  return (
    <li
      className={styles.block}
      data-phase={phase}
      data-detail={detail}
      title={detail === 'bar' ? `${time} ${programme.title}` : undefined}
      style={
        {
          ...placeOf(block),
          '--fill': phase === 'past' ? tone.past : tone.fill,
          '--stripe': tone.stripe,
        } as CSSProperties
      }
    >
      <span className={styles.line}>
        <StartTime time={time} hard={programme.hard === true} />
        <span className={styles.title}>{programme.title}</span>
        <Marks block={block} phase={phase} />
      </span>
      {(detail === 'short' || detail === 'full') && (
        <span className={styles.episode}>Episode {programme.episode}</span>
      )}
      {detail === 'full' && <Tracks titles={block.tracks} />}
    </li>
  );
}
