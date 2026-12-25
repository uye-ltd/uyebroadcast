import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { channelQueries, useChannelRepository } from '@/entities/channel';
import type { Channel } from '@/entities/channel';
import { programmeQueries, useProgrammeRepository } from '@/entities/programme';
import type { Programme } from '@/entities/programme';
import { dayName, rulesQueries, shortDayName, useRulesRepository } from '@/entities/rule';
import type { ChannelRules, DayId, DayRules } from '@/entities/rule';
import { CopyDayDialog } from '@/features/copy-day';
import { WindowPanel } from '@/features/edit-window';
import type { WindowTarget } from '@/features/edit-window';
import { AddSpecialDate, DeleteSpecialDate } from '@/features/manage-special-date';
import { getErrorMessage } from '@/shared/api';
import { useNow } from '@/shared/lib/time';
import {
  Button,
  EmptyState,
  ErrorState,
  Notice,
  Page,
  SegmentedControl,
  Select,
  Spinner,
} from '@/shared/ui';

import { DayRulesGrid } from './day-rules-grid';
import { DaySummary } from './day-summary';

import styles from './week-rules.module.css';

const SCALES = [
  { value: 48, label: 'Compact' },
  { value: 96, label: 'Detailed' },
];
const WEEK = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ value: day, label: shortDayName(day) }));

/** What of the rules is being looked at; kept in the address. */
export interface RulesSelection {
  readonly channel?: number | undefined;
  /** `dates` shows the special dates instead of the week. */
  readonly view?: 'dates' | undefined;
  readonly date?: string | undefined;
}

export interface WeekRulesProps {
  readonly selection: RulesSelection;
  readonly onSelect: (selection: RulesSelection) => void;
  /** Link to the screen where built days are rebuilt. */
  readonly scheduleLink: ReactNode;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

/** Today in UTC as `YYYY-MM-DD`. */
function useToday(): string {
  return new Date(useNow()).toISOString().slice(0, 10);
}

function ChannelChoice({
  channels,
  value,
  onChange,
}: {
  readonly channels: readonly Channel[];
  readonly value: number;
  readonly onChange: (channel: number) => void;
}): ReactNode {
  const options = channels.map((channel) => ({ value: channel.id, label: channel.title }));
  // Keys while they fit a narrow screen side by side, a list otherwise.
  const short = options.map(({ label }) => label).join('').length <= 24 && options.length <= 4;
  return short ? (
    <SegmentedControl label="Channel" options={options} value={value} onValueChange={onChange} />
  ) : (
    <div className={styles.channel}>
      <Select label="Channel" hideLabel options={options} value={value} onValueChange={onChange} />
    </div>
  );
}

function DateKeys({
  dates,
  selected,
  onSelect,
}: {
  readonly dates: readonly DayRules[];
  readonly selected: DayId | undefined;
  readonly onSelect: (date: string) => void;
}): ReactNode {
  return (
    <ul className={styles.keys} aria-label="Special dates">
      {dates.map(({ day, gaps }) => (
        <li key={day}>
          <Button
            size="sm"
            variant={day === selected ? 'primary' : 'secondary'}
            aria-pressed={day === selected}
            onClick={() => {
              onSelect(String(day));
            }}
          >
            {dayName(day)}
            {gaps.length > 0 && ', has empty hours'}
          </Button>
        </li>
      ))}
    </ul>
  );
}

interface EditorProps extends WeekRulesProps {
  readonly channelId: number;
  readonly rules: ChannelRules;
  readonly programmes: readonly Programme[];
  readonly hourHeight: number;
  readonly today: string;
  /** The window in the panel. */
  readonly target: WindowTarget | null;
  readonly onTarget: (target: WindowTarget | null) => void;
}

function SpecialDates({
  channelId,
  today,
  dates,
  date,
  onShow,
  onSaved,
}: {
  readonly channelId: number;
  readonly today: string;
  readonly dates: readonly DayRules[];
  /** The one in the grid; absent while there are none. */
  readonly date: DayRules | undefined;
  readonly onShow: (date: string | undefined) => void;
  readonly onSaved: () => void;
}): ReactNode {
  return (
    <>
      <AddSpecialDate
        channelId={channelId}
        today={today}
        onCreated={(created) => {
          onSaved();
          onShow(created);
        }}
      />
      {date === undefined ? (
        <EmptyState title="No special dates ahead">
          A special date has its own windows for that one day, such as a holiday.
        </EmptyState>
      ) : (
        <>
          <DateKeys dates={dates} selected={date.day} onSelect={onShow} />
          <div>
            <DeleteSpecialDate
              key={date.day}
              channelId={channelId}
              rules={date}
              onDeleted={() => {
                onSaved();
                onShow(undefined);
              }}
            />
          </div>
        </>
      )}
    </>
  );
}

/** The gaps, the grid, and on a narrow screen the choice of the day shown. */
function Days({
  days,
  programmes,
  hourHeight,
  weekly,
  onTarget,
  onCopy,
}: {
  readonly days: readonly DayRules[];
  readonly programmes: readonly Programme[];
  readonly hourHeight: number;
  readonly weekly: boolean;
  readonly onTarget: (target: WindowTarget) => void;
  readonly onCopy: (rules: DayRules) => void;
}): ReactNode {
  const [narrowDay, setNarrowDay] = useState(0);
  const fill = (day: DayId, start: number, chosen: readonly DayId[]): void => {
    onTarget({ day, original: null, start, days: chosen });
  };
  return (
    <>
      <DaySummary
        days={days}
        programmes={programmes}
        onFill={(gap) => {
          fill(gap.days[0] ?? 0, gap.start, gap.days);
        }}
      />
      {weekly && (
        <div className={styles.narrow}>
          <SegmentedControl
            label="Day shown"
            size="sm"
            options={WEEK}
            value={narrowDay}
            onValueChange={setNarrowDay}
          />
        </div>
      )}
      <DayRulesGrid
        days={days}
        programmes={programmes}
        hourHeight={hourHeight}
        narrowDay={weekly ? narrowDay : (days[0]?.day ?? 0)}
        onOpen={(day, window) => {
          onTarget({ day, original: window, start: window.start, days: [day] });
        }}
        onFill={(day, start) => {
          fill(day, start, [day]);
        }}
        onCopy={weekly ? onCopy : undefined}
      />
    </>
  );
}

/** The special date shown: the chosen one, else the first ahead. */
const shownDate = (rules: ChannelRules, date: string | undefined): DayRules | undefined =>
  rules.dates.find(({ day }) => day === date) ?? rules.dates[0];

/** The days in the grid: the week, or one special date. */
function daysShown(rules: ChannelRules, selection: RulesSelection): readonly DayRules[] {
  if (selection.view !== 'dates') {
    return rules.weekdays;
  }
  const date = shownDate(rules, selection.date);
  return date === undefined ? [] : [date];
}

function Editor({
  channelId,
  rules,
  programmes,
  hourHeight,
  today,
  target,
  onTarget,
  selection,
  onSelect,
  scheduleLink,
  onUnsaved,
}: EditorProps): ReactNode {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState<DayRules | null>(null);
  const special = selection.view === 'dates';
  const days = daysShown(rules, selection);
  const onSaved = (): void => {
    setSaved(true);
  };
  return (
    <>
      {saved && (
        <Notice actions={scheduleLink}>
          Saved. Days already built do not change by themselves: rebuild them on the Schedule
          screen.
        </Notice>
      )}
      {special && (
        <SpecialDates
          channelId={channelId}
          today={today}
          dates={rules.dates}
          date={days[0]}
          onSaved={onSaved}
          onShow={(date) => {
            onSelect({ ...selection, date });
          }}
        />
      )}
      {days.length > 0 && (
        <Days
          days={days}
          programmes={programmes}
          hourHeight={hourHeight}
          weekly={!special}
          onTarget={onTarget}
          onCopy={setCopied}
        />
      )}
      {target !== null && (
        <WindowPanel
          channelId={channelId}
          days={typeof target.day === 'number' ? rules.weekdays : days}
          target={target}
          programmes={programmes}
          onClose={() => {
            onTarget(null);
          }}
          onSaved={onSaved}
          onUnsaved={onUnsaved}
        />
      )}
      {copied !== null && (
        <CopyDayDialog
          channelId={channelId}
          from={rules.weekdays.find(({ day }) => day === copied.day) ?? copied}
          week={rules.weekdays}
          onClose={() => {
            setCopied(null);
          }}
          onCopied={onSaved}
        />
      )}
    </>
  );
}

function useWeekRules(selection: RulesSelection) {
  const today = useToday();
  const channels = useQuery(channelQueries.list(useChannelRepository()));
  const active = channels.data?.filter((channel) => !channel.archived) ?? [];
  const channelId = (active.find(({ id }) => id === selection.channel) ?? active[0])?.id;
  const rulesRepository = useRulesRepository();
  const rules = useQuery({
    ...rulesQueries.channel(rulesRepository, channelId ?? 0, today),
    enabled: channelId !== undefined,
  });
  const programmes = useQuery(programmeQueries.all(useProgrammeRepository()));
  const failed = [channels, rules, programmes].filter(
    (query) => query.isError && query.data === undefined,
  );
  return { today, channels, active, channelId, rules, programmes, failed };
}

/** A new window at the first empty time of what is shown. */
function newWindow(rules: ChannelRules, selection: RulesSelection): WindowTarget | null {
  const days = daysShown(rules, selection);
  const open = days.find((day) => day.gaps.length > 0) ?? days[0];
  return open === undefined
    ? null
    : { day: open.day, original: null, start: open.gaps[0]?.start ?? 0, days: [open.day] };
}

function Content({
  state,
  ...editor
}: Omit<EditorProps, 'channelId' | 'rules' | 'programmes' | 'today'> & {
  readonly state: ReturnType<typeof useWeekRules>;
}): ReactNode {
  const { today, channels, channelId, rules, programmes, failed } = state;
  if (failed.length > 0) {
    return (
      <ErrorState
        title="Could not load the rules"
        message={getErrorMessage(failed[0]?.error)}
        onRetry={() => {
          for (const query of failed) {
            void query.refetch();
          }
        }}
      />
    );
  }
  if (channels.data !== undefined && channelId === undefined) {
    return (
      <EmptyState title="No channels yet">
        Rules belong to a channel. Create one on the Channels screen.
      </EmptyState>
    );
  }
  if (channelId === undefined || rules.data === undefined || programmes.data === undefined) {
    return <Spinner label="Loading the rules" />;
  }
  return (
    <Editor
      {...editor}
      key={channelId}
      channelId={channelId}
      rules={rules.data}
      programmes={programmes.data}
      today={today}
    />
  );
}

/** The rules screen: the channel, its week or special dates, and the panel of a window. */
export function WeekRules(props: WeekRulesProps): ReactNode {
  const { selection, onSelect } = props;
  const state = useWeekRules(selection);
  const { active, channelId, rules } = state;
  const [hourHeight, setHourHeight] = useState(48);
  const [target, setTarget] = useState<WindowTarget | null>(null);
  const addable = rules.data === undefined ? null : newWindow(rules.data, selection);
  return (
    <Page
      title="Rules"
      oneLine
      actions={
        channelId !== undefined && (
          <>
            <ChannelChoice
              channels={active}
              value={channelId}
              onChange={(channel) => {
                onSelect({ ...selection, channel, date: undefined });
              }}
            />
            <Button
              variant="primary"
              disabled={addable === null}
              onClick={() => {
                setTarget(addable);
              }}
            >
              Add window
            </Button>
          </>
        )
      }
    >
      <div className={styles.root}>
        <div className={styles.views}>
          <SegmentedControl
            label="Show"
            options={[
              { value: 'week', label: 'Weekly template' },
              { value: 'dates', label: `Special dates (${String(rules.data?.dates.length ?? 0)})` },
            ]}
            value={selection.view ?? 'week'}
            onValueChange={(view) => {
              onSelect({ ...selection, view: view === 'dates' ? 'dates' : undefined });
            }}
          />
          <SegmentedControl
            label="Scale"
            options={SCALES}
            value={hourHeight}
            onValueChange={setHourHeight}
          />
        </div>
        <Content
          {...props}
          state={state}
          hourHeight={hourHeight}
          target={target}
          onTarget={setTarget}
        />
      </div>
    </Page>
  );
}
