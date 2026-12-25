import { useState } from 'react';
import type { ReactNode } from 'react';

import { editableFrom } from '@/entities/day';
import type { Airing, Day } from '@/entities/day';
import { formatSpan, formatTimeOfDay } from '@/shared/lib/time';
import { Button, Select } from '@/shared/ui';

import { swapTimes } from '../model/consequences';

import styles from './edit-day.module.css';

const labelOf = (airing: Airing): string =>
  `${formatTimeOfDay(airing.start)} ${airing.programmeTitle} #${String(airing.episodeNumber)}`;

/** What the exchange does to the times, before it is made. */
function outcome(day: Day, airing: Airing, other: Airing): string {
  const [mine, theirs] = swapTimes(airing, other);
  const [from, to] = [Math.min(airing.end, other.end), Math.max(airing.start, other.start)];
  const shifts =
    mine.end - mine.start !== theirs.end - theirs.start &&
    day.airings.some(({ start }) => start >= from && start < to);
  return `This one airs ${formatSpan(mine)}, ${other.programmeTitle} ${formatSpan(theirs)}.${
    shifts ? ' Those between them shift.' : ''
  }`;
}

/** Exchanges an airing with a neighbour or with any other one of the day. */
export function OrderForm({
  day,
  airing,
  minute,
  disabled,
  onSwap,
}: {
  readonly day: Day;
  readonly airing: Airing;
  readonly minute: number;
  readonly disabled: boolean;
  readonly onSwap: (withId: string) => void;
}): ReactNode {
  const [chosen, setChosen] = useState<string | null>(null);
  const first = editableFrom(minute);
  const index = day.airings.findIndex(({ id }) => id === airing.id);
  const free = day.airings.filter(({ id, start }) => id !== airing.id && start >= first);
  const before = free.find(({ id }) => id === day.airings[index - 1]?.id);
  const after = free.find(({ id }) => id === day.airings[index + 1]?.id);
  const other = free.find(({ id }) => id === chosen) ?? after ?? before;
  if (other === undefined) {
    return null;
  }
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>Order</legend>
      <div className={styles.fields}>
        <div className={styles.grow}>
          <Select
            label="Swap with"
            options={free.map((item) => ({ value: item.id, label: labelOf(item) }))}
            value={other.id}
            onValueChange={setChosen}
          />
        </div>
        <Button
          disabled={disabled}
          onClick={() => {
            onSwap(other.id);
          }}
        >
          Swap
        </Button>
      </div>
      <p className={styles.hint}>{outcome(day, airing, other)}</p>
      <div className={styles.keys}>
        <Button
          size="sm"
          disabled={disabled || before === undefined}
          onClick={() => {
            onSwap(before?.id ?? '');
          }}
        >
          Move earlier
        </Button>
        <Button
          size="sm"
          disabled={disabled || after === undefined}
          onClick={() => {
            onSwap(after?.id ?? '');
          }}
        >
          Move later
        </Button>
      </div>
    </fieldset>
  );
}
