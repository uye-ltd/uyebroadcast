import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { ChannelChoice } from '@/entities/channel';
import { dayQueries, dayStateOf, editableFrom, minuteAt, useDayRepository } from '@/entities/day';
import type { Airing, ChannelDay, DateSchedule, Day, DayRef, Hole } from '@/entities/day';
import { programmeQueries, useProgrammeRepository } from '@/entities/programme';
import type { Programme } from '@/entities/programme';
import { dayErrorMessage, InsertPanel, RebuildDialog, useEditDay } from '@/features/edit-day';
import type { EditDone } from '@/features/edit-day';
import { getErrorMessage } from '@/shared/api';
import { addDays, dateOf, formatDate, useNow } from '@/shared/lib/time';
import { Badge, Button, EmptyState, ErrorState, Notice, Page, Spinner } from '@/shared/ui';

import { lastEditOf } from '../model/last-edit';
import type { LastEdit } from '../model/last-edit';
import { airsAt } from '../model/words';

import { AiringPanel } from './airing-panel';
import type { AiringPanelProps } from './airing-panel';
import type { ColumnActions } from './channel-column';
import { DayGrid, NORMAL_SCALE } from './day-grid';
import { DayNavigation } from './day-navigation';
import { Problems, TomorrowNotice, UnsentNotice } from './day-notices';
import { EditStatus } from './edit-status';

import styles from './day-schedule.module.css';

/** What of the schedule is being looked at; kept in the address. */
export interface ScheduleSelection {
  /** `YYYY-MM-DD`; absent for today, which then follows the clock. */
  readonly date?: string | undefined;
  /** The channel shown on a narrow screen. */
  readonly channel?: number | undefined;
  /** An airing to open the panel of, for a link from elsewhere. */
  readonly airing?: string | undefined;
}

export interface DayScheduleProps {
  readonly selection: ScheduleSelection;
  readonly onSelect: (selection: ScheduleSelection) => void;
  readonly renderEpisodeLink: AiringPanelProps['renderEpisodeLink'];
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

/** The panel that is open, on the day it was opened on. */
type Target = DayRef &
  (
    | { readonly type: 'airing'; readonly airing: Airing }
    | { readonly type: 'insert'; readonly start: number; readonly room: number | null }
    | { readonly type: 'rebuild' }
  );

/** An archived channel is shown only for the days it had. */
const shown = (schedule: DateSchedule, today: string): readonly ChannelDay[] =>
  schedule.channels.filter(({ channel }) => !channel.archived || schedule.date < today);

function useSchedule(selection: ScheduleSelection) {
  const repository = useDayRepository();
  const localNow = useNow();
  const today = dateOf(localNow);
  const date = selection.date ?? today;
  const schedule = useQuery(dayQueries.date(repository, date));
  const tomorrow = useQuery(dayQueries.date(repository, addDays(today, 1)));
  const programmes = useQuery(programmeQueries.all(useProgrammeRepository()));
  // Locks follow the clock of the server.
  const nowMs = localNow + (schedule.data?.clockOffsetMs ?? 0);
  return { today, date, schedule, tomorrow, programmes: programmes.data ?? [], nowMs };
}

type ScheduleState = ReturnType<typeof useSchedule>;

/** Where a new airing starts when no hole was chosen: the first hole that can be filled. */
function newAiring(day: Day, minute: number, hole: Hole | null) {
  const first = editableFrom(minute);
  const chosen = hole ?? day.holes.find(({ end }) => end > first) ?? null;
  const start = Math.max(chosen?.start ?? first, first);
  return { start, room: chosen === null ? null : chosen.end - start };
}

interface PanelsProps {
  readonly target: Target;
  readonly nowMs: number;
  readonly programmes: readonly Programme[];
  readonly last: LastEdit | null;
  readonly renderEpisodeLink: AiringPanelProps['renderEpisodeLink'];
  readonly onLast: (last: LastEdit) => void;
  readonly onClose: () => void;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

/** The panel of the target, on the date and the channel it was opened on. */
function OpenPanel({
  target,
  nowMs,
  programmes,
  last,
  renderEpisodeLink,
  onLast,
  onClose,
  onUnsaved,
  schedule,
  item,
}: PanelsProps & {
  readonly schedule: DateSchedule;
  readonly item: ChannelDay & { readonly day: Day };
}): ReactNode {
  const { channel, day } = item;
  const minute = minuteAt(target.date, nowMs);
  const onDone = (done: EditDone): void => {
    onLast(lastEditOf(done, programmes));
  };
  const common = { day, channelTitle: channel.title, minute, onClose, onDone };
  switch (target.type) {
    case 'insert':
      return (
        <InsertPanel
          {...common}
          start={target.start}
          room={target.room}
          programmes={programmes}
          airsAt={(id) => airsAt(schedule, id)}
        />
      );
    case 'rebuild':
      return <RebuildDialog {...common} />;
    case 'airing':
      return (
        <AiringPanel
          target={target}
          schedule={schedule}
          item={item}
          minute={minute}
          programmes={programmes}
          status={
            last?.channelId === channel.id &&
            last.date === target.date && (
              <EditStatus
                last={last}
                day={day}
                channelTitle={channel.title}
                programmes={programmes}
                onUndone={onLast}
              />
            )
          }
          renderEpisodeLink={renderEpisodeLink}
          onDone={onDone}
          onClose={onClose}
          onUnsaved={onUnsaved}
        />
      );
  }
}

function Panels(props: PanelsProps): ReactNode {
  const { date, channelId } = props.target;
  // Its own date: the screen moves on at midnight, an open panel does not.
  const { data: schedule } = useQuery(dayQueries.date(useDayRepository(), date));
  if (schedule === undefined) {
    return null;
  }
  const item = schedule.channels.find(({ channel }) => channel.id === channelId);
  return item?.day ? (
    <OpenPanel {...props} schedule={schedule} item={{ channel: item.channel, day: item.day }} />
  ) : null;
}

function TomorrowReady({ channels }: { readonly channels: readonly ChannelDay[] }): ReactNode {
  // Before the first minute of tomorrow.
  const ready = channels.every(({ day }) => dayStateOf(day, -2) === 'sent');
  return channels.length > 0 && ready ? (
    <span className={styles.tomorrow}>
      <Badge tone="ok">Tomorrow is ready on every channel</Badge>
    </span>
  ) : null;
}

function StatusLine({
  last,
  state,
  onLast,
}: {
  readonly last: LastEdit | null;
  readonly state: ScheduleState;
  readonly onLast: (last: LastEdit) => void;
}): ReactNode {
  const { schedule, tomorrow, today, programmes } = state;
  const edited = last?.date === state.date ? last : null;
  const item = schedule.data?.channels.find(({ channel }) => channel.id === edited?.channelId);
  return (
    <div className={styles.status}>
      {edited !== null && item !== undefined && (
        <EditStatus
          last={edited}
          day={item.day}
          channelTitle={item.channel.title}
          programmes={programmes}
          onUndone={onLast}
        />
      )}
      {tomorrow.data !== undefined && <TomorrowReady channels={shown(tomorrow.data, today)} />}
    </div>
  );
}

function StaleNotice({ state }: { readonly state: ScheduleState }): ReactNode {
  const { schedule, tomorrow } = state;
  const failed = [schedule, tomorrow].filter((query) => query.isError);
  return failed.length === 0 ? null : (
    <Notice
      tone="warning"
      actions={
        <Button
          size="sm"
          onClick={() => {
            for (const query of failed) {
              void query.refetch();
            }
          }}
        >
          Try again
        </Button>
      }
    >
      {schedule.isError
        ? 'Could not refresh the day. What you see may be out of date.'
        : 'Could not check whether tomorrow is ready.'}{' '}
      {getErrorMessage(failed[0]?.error)}
    </Notice>
  );
}

/** What is wrong with tomorrow and with the days on the screen. */
function Notices({
  state,
  channels,
  selectedId,
  minute,
  onFill,
  onOpen,
  onTomorrow,
}: {
  readonly state: ScheduleState;
  readonly channels: readonly ChannelDay[];
  readonly selectedId: number;
  readonly minute: number;
  readonly onFill: (channelId: number, hole: Hole) => void;
  readonly onOpen: (channelId: number, airing: Airing) => void;
  readonly onTomorrow: () => void;
}): ReactNode {
  const { today, date, tomorrow } = state;
  return (
    <>
      <StaleNotice state={state} />
      {tomorrow.data !== undefined && date !== tomorrow.data.date && (
        <TomorrowNotice channels={shown(tomorrow.data, today)} onOpen={onTomorrow} />
      )}
      {date >= today && (
        <>
          <Problems
            channels={channels}
            selectedId={selectedId}
            minute={minute}
            onFill={onFill}
            onOpen={onOpen}
          />
          <UnsentNotice channels={channels} minute={minute} />
        </>
      )}
    </>
  );
}

/** The airing that the address points at. */
function linkedTarget(
  date: string,
  channels: readonly ChannelDay[],
  airingId: string | undefined,
): Target | null {
  for (const { channel, day } of channels) {
    const airing = day?.airings.find(({ id }) => id === airingId);
    if (airing !== undefined) {
      return { type: 'airing', channelId: channel.id, date, airing };
    }
  }
  return null;
}

/** The panel that is open: one opened on the screen, or the one of the address until it is closed. */
function useTarget(date: string, channels: readonly ChannelDay[], airingId: string | undefined) {
  const [target, setTarget] = useState<Target | null>(null);
  const [dismissed, setDismissed] = useState<string>();
  const linked = airingId === dismissed ? null : linkedTarget(date, channels, airingId);
  return {
    target: target ?? linked,
    setTarget,
    close: () => {
      setTarget(null);
      setDismissed(airingId);
    },
  };
}

/** The panel that is open, the last change, and what the keys of the grid do. */
function useActions(
  { date, programmes, nowMs }: ScheduleState,
  channels: readonly ChannelDay[],
  linked: string | undefined,
) {
  const { target, setTarget, close } = useTarget(date, channels, linked);
  const [last, setLast] = useState<LastEdit | null>(null);
  const swap = useEditDay();
  const actions: ColumnActions = {
    onOpen: (channelId, airing) => {
      setTarget({ type: 'airing', channelId, date, airing });
    },
    onFill: (channelId, hole) => {
      const day = channels.find(({ channel }) => channel.id === channelId)?.day;
      if (day) {
        const airing = newAiring(day, minuteAt(date, nowMs), hole);
        setTarget({ type: 'insert', channelId, date, ...airing });
      }
    },
    onRebuild: (channelId) => {
      setTarget({ type: 'rebuild', channelId, date });
    },
    onSwap: (day, airingId, withId) => {
      const onSuccess = (done: EditDone): void => {
        setLast(lastEditOf(done, programmes));
      };
      swap.mutate({ day, edit: { type: 'swap', airingId, withId } }, { onSuccess });
    },
  };
  return { actions, target, close, last, setLast, swapError: swap.error };
}

function Loaded({
  channels,
  selectedId,
  state,
  selection,
  onSelect,
  renderEpisodeLink,
  onUnsaved,
}: DayScheduleProps & {
  readonly channels: readonly ChannelDay[];
  /** The channel shown on a narrow screen. */
  readonly selectedId: number;
  readonly state: ScheduleState;
}): ReactNode {
  const { today, date, programmes, nowMs } = state;
  const [scale, setScale] = useState(NORMAL_SCALE);
  const { actions, target, close, last, setLast, swapError } = useActions(
    state,
    channels,
    selection.airing,
  );
  const minute = minuteAt(date, nowMs);
  return (
    <div className={styles.root}>
      <div className={styles.notices}>
        <Notices
          state={state}
          channels={channels}
          selectedId={selectedId}
          minute={minute}
          onFill={actions.onFill}
          onOpen={actions.onOpen}
          onTomorrow={() => {
            onSelect({ ...selection, date: addDays(today, 1) });
          }}
        />
        {swapError !== null && <Notice tone="danger">{dayErrorMessage(swapError)}</Notice>}
        {channels.length > 1 && (
          <div className={styles.narrow}>
            <ChannelChoice
              channels={channels.map(({ channel }) => channel)}
              value={selectedId}
              onChange={(channel) => {
                onSelect({ ...selection, channel });
              }}
            />
          </div>
        )}
      </div>
      <DayGrid
        channels={channels}
        date={date}
        today={today}
        minute={minute}
        scale={scale}
        onScale={setScale}
        selectedId={selectedId}
        actions={actions}
      />
      <StatusLine last={last} state={state} onLast={setLast} />
      {target !== null && (
        <Panels
          target={target}
          nowMs={nowMs}
          programmes={programmes}
          last={last}
          renderEpisodeLink={renderEpisodeLink}
          onLast={setLast}
          onClose={close}
          onUnsaved={onUnsaved}
        />
      )}
    </div>
  );
}

function Content(props: DayScheduleProps & { readonly state: ScheduleState }): ReactNode {
  const { state, selection } = props;
  const { data, isError, error, refetch } = state.schedule;
  if (data === undefined) {
    return isError ? (
      <ErrorState
        title="Could not load the day"
        message={getErrorMessage(error)}
        onRetry={() => {
          void refetch();
        }}
      />
    ) : (
      <Spinner label="Loading the day" />
    );
  }
  const channels = shown(data, state.today);
  const selected = channels.find(({ channel }) => channel.id === selection.channel) ?? channels[0];
  return selected === undefined ? (
    <EmptyState title="No channels yet">
      A day belongs to a channel. Create one on the Channels screen.
    </EmptyState>
  ) : (
    <Loaded {...props} channels={channels} selectedId={selected.channel.id} />
  );
}

/** The main screen: one UTC day of every channel, what is wrong with it, and every change of it. */
export function DaySchedule(props: DayScheduleProps): ReactNode {
  const { selection, onSelect } = props;
  const state = useSchedule(selection);
  const { today, date } = state;
  return (
    <Page
      title={formatDate(date)}
      oneLine
      fill
      actions={
        <DayNavigation
          date={date}
          today={today}
          onDate={(next) => {
            onSelect({ ...selection, date: next === today ? undefined : next });
          }}
        />
      }
    >
      <Content {...props} state={state} />
    </Page>
  );
}
