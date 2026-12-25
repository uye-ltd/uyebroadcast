import type { ReactNode } from 'react';

import { blockersOf, dayStateOf } from '@/entities/day';
import type { Airing, ChannelDay, Day, Hole } from '@/entities/day';
import { dayErrorMessage, useSendDays } from '@/features/edit-day';
import { formatSpan, formatTimeOfDay } from '@/shared/lib/time';
import { Button, Notice } from '@/shared/ui';

import { HOLE_REASONS, meanwhile, trouble, WARNINGS } from '../model/words';

import styles from './day-schedule.module.css';

/** Says on every other date which channels are not ready for tomorrow. */
export function TomorrowNotice({
  channels,
  onOpen,
}: {
  readonly channels: readonly ChannelDay[];
  readonly onOpen: () => void;
}): ReactNode {
  // Minute 0 is always editable, so everything that is wrong with tomorrow counts.
  const troubles = channels.flatMap((item) => {
    const what = trouble(item, -2);
    return what === null ? [] : [`${item.channel.title}: ${what}.`];
  });
  return troubles.length === 0 ? null : (
    <Notice
      tone="warning"
      actions={
        <Button size="sm" onClick={onOpen}>
          Open tomorrow
        </Button>
      }
    >
      <strong>Tomorrow is not ready.</strong> {troubles.join(' ')}
    </Notice>
  );
}

function Fixes({
  day,
  minute,
  onFill,
  onOpen,
}: {
  readonly day: Day;
  readonly minute: number;
  readonly onFill: (hole: Hole) => void;
  readonly onOpen: (airing: Airing) => void;
}): ReactNode {
  const { holes, warnings } = blockersOf(day, minute);
  return (
    <ul className={styles.fixes}>
      {holes.map((hole) => (
        <li key={hole.start} className={styles.fix}>
          <Button
            size="sm"
            onClick={() => {
              onFill(hole);
            }}
          >
            Fill {formatSpan(hole)}
          </Button>
          {HOLE_REASONS[hole.reason]}
        </li>
      ))}
      {warnings.map(({ airing, code }) => (
        <li key={airing.id} className={styles.fix}>
          <Button
            size="sm"
            onClick={() => {
              onOpen(airing);
            }}
          >
            Fix {formatTimeOfDay(airing.start)} {airing.programmeTitle}
          </Button>
          {WARNINGS[code]}
        </li>
      ))}
    </ul>
  );
}

/** What keeps the days on the screen off the air, each with the key that fixes it. */
export function Problems({
  channels,
  selectedId,
  minute,
  onFill,
  onOpen,
}: {
  readonly channels: readonly ChannelDay[];
  /** The channel shown on a narrow screen. */
  readonly selectedId: number | undefined;
  readonly minute: number;
  readonly onFill: (channelId: number, hole: Hole) => void;
  readonly onOpen: (channelId: number, airing: Airing) => void;
}): ReactNode {
  const broken = channels.flatMap(({ channel, day }) =>
    day !== null && dayStateOf(day, minute) === 'broken' ? [{ channel, day }] : [],
  );
  return broken.length === 0 ? null : (
    <div className={styles.problems}>
      {broken.map(({ channel, day }) => (
        <section
          key={channel.id}
          className={styles.problem}
          data-selected={channel.id === selectedId || undefined}
          aria-label={`${channel.title} will not air`}
        >
          <p>
            <strong className={styles.off}>{channel.title} will not air.</strong> {meanwhile(day)}
          </p>
          <Fixes
            day={day}
            minute={minute}
            onFill={(hole) => {
              onFill(channel.id, hole);
            }}
            onOpen={(airing) => {
              onOpen(channel.id, airing);
            }}
          />
        </section>
      ))}
    </div>
  );
}

/** Days with nothing wrong that the radio was not given. */
export function UnsentNotice({
  channels,
  minute,
}: {
  readonly channels: readonly ChannelDay[];
  readonly minute: number;
}): ReactNode {
  const send = useSendDays();
  const unsent = channels.filter(({ day }) => dayStateOf(day, minute) === 'unsent');
  return unsent.length === 0 ? null : (
    <Notice
      tone="warning"
      actions={
        <Button
          size="sm"
          disabled={send.isPending}
          onClick={() => {
            send.mutate();
          }}
        >
          {send.isPending ? 'Sending' : 'Send to the radio'}
        </Button>
      }
    >
      <strong>{unsent.map(({ channel }) => channel.title).join(', ')}: ready, but not sent.</strong>{' '}
      Nothing is wrong with the rest of the day any more.
      {send.isError && ` Not sent: ${dayErrorMessage(send.error)}`}
    </Notice>
  );
}
