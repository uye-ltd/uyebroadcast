import type { ReactNode } from 'react';

import type { Channel } from '@/entities/channel';
import { dayStateOf, editableFrom, MAX_DAYS_AHEAD } from '@/entities/day';
import type { Airing, ChannelDay, Day, DayState, Hole } from '@/entities/day';
import { dayErrorMessage, useBuildDay } from '@/features/edit-day';
import { addDays, formatShortDate, formatSpan, formatTimeOfDay } from '@/shared/lib/time';
import { Badge, Button, DayColumn, DaySlot, Icon, Menu, Notice } from '@/shared/ui';
import type { BadgeTone } from '@/shared/ui';

import { HOLE_REASONS, holeName, nowAndNext, WARNINGS } from '../model/words';

import { AiringBlock } from './airing-block';

import styles from './day-grid.module.css';

/** What a column asks the screen to open or do. */
export interface ColumnActions {
  readonly onOpen: (channelId: number, airing: Airing) => void;
  readonly onFill: (channelId: number, hole: Hole | null) => void;
  readonly onRebuild: (channelId: number) => void;
  readonly onSwap: (day: Day, airingId: string, withId: string) => void;
}

const STATES: Record<DayState, readonly [BadgeTone, string]> = {
  unbuilt: ['neutral', 'Not built'],
  over: ['neutral', 'Over'],
  broken: ['danger', 'Will not air'],
  unsent: ['warning', 'Ready, not sent'],
  sent: ['ok', 'Ready and sent'],
};

function NowNext({
  day,
  minute,
}: {
  readonly day: Day | null;
  readonly minute: number;
}): ReactNode {
  if (day === null) {
    return <p className={styles.next}>The radio plays its rotation</p>;
  }
  const { now, next } = nowAndNext(day, minute);
  return (
    <>
      <p className={styles.now}>
        {now === undefined
          ? 'Nothing planned now'
          : `Now ${now.programmeTitle} until ${formatTimeOfDay(now.end)}`}
      </p>
      <p className={styles.next}>
        {next === undefined
          ? 'Nothing more today'
          : `Next ${formatTimeOfDay(next.start)} ${next.programmeTitle}`}
      </p>
    </>
  );
}

function Head({
  item,
  minute,
  isToday,
  headingId,
  readOnly,
  actions,
}: {
  readonly item: ChannelDay;
  readonly minute: number;
  readonly isToday: boolean;
  readonly headingId: string;
  readonly readOnly: boolean;
  readonly actions: ColumnActions;
}): ReactNode {
  const { channel, day } = item;
  const [tone, words] = STATES[dayStateOf(day, minute)];
  return (
    <div className={styles.head}>
      <div className={styles.title}>
        <h2 id={headingId} className={styles.name} title={channel.title}>
          {channel.title}
        </h2>
        <Badge tone={tone}>{words}</Badge>
        {!readOnly && day !== null && (
          <Menu
            trigger={
              <Button variant="quiet" size="sm" square aria-label={`Change ${channel.title}`}>
                <Icon name="more" />
              </Button>
            }
            actions={[
              {
                label: 'Add an airing',
                onSelect: () => {
                  actions.onFill(channel.id, null);
                },
              },
              {
                label: 'Rebuild by the rules',
                onSelect: () => {
                  actions.onRebuild(channel.id);
                },
              },
            ]}
          />
        )}
      </div>
      {isToday && <NowNext day={day} minute={minute} />}
    </div>
  );
}

/** Offers to build a day that does not exist, or says why it cannot be built. */
function Unbuilt({
  channelId,
  date,
  today,
}: {
  readonly channelId: number;
  readonly date: string;
  readonly today: string;
}): ReactNode {
  const build = useBuildDay();
  if (date < today) {
    return <p className={styles.unbuilt}>No day was built for this date.</p>;
  }
  const from = addDays(date, -MAX_DAYS_AHEAD);
  if (from > today) {
    return (
      <p className={styles.unbuilt}>
        Too far ahead. This day can be built from {formatShortDate(from)}.
      </p>
    );
  }
  return (
    <div className={styles.unbuilt}>
      <p>
        No day yet. Days are built by the rules every morning for the next day; you can build this
        one now.
      </p>
      <Button
        disabled={build.isPending}
        onClick={() => {
          build.mutate({ channelId, date });
        }}
      >
        {build.isPending ? 'Building' : 'Build the day'}
      </Button>
      {build.isError && <Notice tone="danger">{dayErrorMessage(build.error)}</Notice>}
    </div>
  );
}

function HoleSlot({
  hole,
  minute,
  readOnly,
  onFill,
}: {
  readonly hole: Hole;
  readonly minute: number;
  readonly readOnly: boolean;
  readonly onFill: () => void;
}): ReactNode {
  const fillable = !readOnly && hole.end > editableFrom(minute);
  const words = (
    <span className={styles.plate} aria-hidden="true">
      <span className={styles.plateTime}>
        {fillable ? 'Fill' : 'Empty'} {formatSpan(hole)}
      </span>{' '}
      <span>{HOLE_REASONS[hole.reason]}</span>
    </span>
  );
  return (
    <DaySlot start={hole.start} end={hole.end} gap={fillable && hole.blocking ? true : 'past'}>
      {fillable ? (
        <button
          type="button"
          className={styles.fill}
          aria-label={`Fill ${holeName(hole)}`}
          onClick={onFill}
        >
          {words}
        </button>
      ) : (
        <div className={styles.empty} role="img" aria-label={holeName(hole)}>
          {words}
        </div>
      )}
    </DaySlot>
  );
}

/** The airings and holes of a day in time order. */
const slotsOf = (day: Day) =>
  [
    ...day.airings.map((airing) => ({ start: airing.start, airing })),
    ...day.holes.map((hole) => ({ start: hole.start, hole })),
  ].toSorted((a, b) => a.start - b.start);

function Slots({
  channel,
  day,
  minute,
  hourHeight,
  readOnly,
  actions,
}: {
  readonly channel: Channel;
  readonly day: Day;
  readonly minute: number;
  readonly hourHeight: number;
  readonly readOnly: boolean;
  readonly actions: ColumnActions;
}): ReactNode {
  const problems = new Map(day.warnings.map(({ airingId, code }) => [airingId, WARNINGS[code]]));
  return (
    <DayColumn label={`${channel.title}, airings and holes`}>
      {slotsOf(day).map((slot) =>
        'airing' in slot ? (
          <DaySlot key={slot.airing.id} start={slot.start} end={slot.airing.end}>
            <AiringBlock
              airing={slot.airing}
              minute={minute}
              onAir={day.sentVersion !== null}
              problem={problems.get(slot.airing.id) ?? null}
              readOnly={readOnly}
              hourHeight={hourHeight}
              column={`${String(channel.id)} ${day.date}`}
              onOpen={() => {
                actions.onOpen(channel.id, slot.airing);
              }}
              onSwap={(dropped) => {
                actions.onSwap(day, dropped, slot.airing.id);
              }}
            />
          </DaySlot>
        ) : (
          <HoleSlot
            key={`hole-${String(slot.start)}`}
            hole={slot.hole}
            minute={minute}
            readOnly={readOnly}
            onFill={() => {
              actions.onFill(channel.id, slot.hole);
            }}
          />
        ),
      )}
    </DayColumn>
  );
}

/** The day of one channel: its state, then its airings and holes in time order. */
export function ChannelColumn({
  item,
  date,
  today,
  minute,
  hourHeight,
  selected,
  actions,
}: {
  readonly item: ChannelDay;
  readonly date: string;
  readonly today: string;
  readonly minute: number;
  readonly hourHeight: number;
  /** The one shown on a narrow screen. */
  readonly selected: boolean;
  readonly actions: ColumnActions;
}): ReactNode {
  const { channel, day } = item;
  const headingId = `channel-${String(channel.id)}`;
  const readOnly = date < today || channel.archived;
  return (
    <section
      className={styles.channel}
      data-selected={selected || undefined}
      aria-labelledby={headingId}
    >
      <Head
        item={item}
        minute={minute}
        isToday={date === today}
        headingId={headingId}
        readOnly={readOnly}
        actions={actions}
      />
      {day === null ? (
        <div className={styles.none}>
          <Unbuilt channelId={channel.id} date={date} today={today} />
        </div>
      ) : (
        <Slots
          channel={channel}
          day={day}
          minute={minute}
          hourHeight={hourHeight}
          readOnly={readOnly}
          actions={actions}
        />
      )}
    </section>
  );
}
