import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';

import { channelQueries, useChannelRepository } from '@/entities/channel';
import type { Channel } from '@/entities/channel';
import { dayQueries, useDayRepository } from '@/entities/day';
import type { DaySummary } from '@/entities/day';
import { getErrorMessage } from '@/shared/api';
import {
  addDays,
  daysBetween,
  formatDate,
  formatMonth,
  useToday,
  weekdayOf,
} from '@/shared/lib/time';
import { Button, EmptyState, ErrorState, LoadMore, Notice, Spinner } from '@/shared/ui';

import styles from './archive-calendar.module.css';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const STATES = { ready: 'complete', incomplete: 'incomplete', none: 'not built' } as const;

type State = keyof typeof STATES;

const stateOf = (days: readonly DaySummary[], date: string, channel: Channel): State => {
  const day = days.find((item) => item.date === date && item.channelId === channel.id);
  if (day === undefined) {
    return 'none';
  }
  return day.ready ? 'ready' : 'incomplete';
};

export interface ArchiveCalendarProps {
  /** Draws the link to the schedule of a day. */
  readonly renderDayLink: (
    date: string,
    link: { readonly label: string; readonly className: string; readonly children: ReactNode },
  ) => ReactNode;
}

interface Month {
  readonly month: string;
  /** Its last day that is over. */
  readonly until: string;
  readonly days: readonly DaySummary[];
}

function DayCell({
  date,
  days,
  channels,
  renderDayLink,
}: ArchiveCalendarProps & {
  readonly date: string;
  readonly days: readonly DaySummary[];
  readonly channels: readonly Channel[];
}): ReactNode {
  const states = channels.map((channel) => ({ channel, state: stateOf(days, date, channel) }));
  const words = states.map(({ channel, state }) => `${channel.title} ${STATES[state]}`).join(', ');
  return renderDayLink(date, {
    label: `${formatDate(date)}: ${words}`,
    className: styles.day,
    children: (
      <>
        <span className={styles.number}>{Number(date.slice(8))}</span>
        {states.map(({ channel, state }) => (
          <span
            key={channel.id}
            className={styles.channel}
            title={`${channel.title}: ${STATES[state]}`}
          >
            <span className={styles.mark} data-state={state} />
            <span className={styles.name}>{channel.title}</span>
          </span>
        ))}
      </>
    ),
  });
}

function MonthGrid({
  month: { month, until, days },
  channels,
  renderDayLink,
}: ArchiveCalendarProps & {
  readonly month: Month;
  readonly channels: readonly Channel[];
}): ReactNode {
  // An archived channel is listed only in the months it had days.
  const shown = channels.filter(
    ({ id, archived }) => !archived || days.some((day) => day.channelId === id),
  );
  const first = `${month}-01`;
  const dates = Array.from({ length: daysBetween(first, until) + 1 }, (_, index) =>
    addDays(first, index),
  );
  return (
    <section className={styles.month} aria-label={formatMonth(month)}>
      <h2 className={styles.title}>{formatMonth(month)}</h2>
      {days.length === 0 ? (
        <p className={styles.hint}>No days were built in this month.</p>
      ) : (
        <>
          <div className={styles.weekdays} aria-hidden="true">
            {WEEKDAYS.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
          <ol className={styles.grid}>
            {dates.map((date) => (
              <li
                key={date}
                className={styles.cell}
                style={{ '--column': weekdayOf(date) + 1 } as CSSProperties}
              >
                <DayCell date={date} days={days} channels={shown} renderDayLink={renderDayLink} />
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function Legend({ channels }: { readonly channels: readonly Channel[] }): ReactNode {
  const active = channels.filter(({ archived }) => !archived).map(({ title }) => title);
  return (
    <div className={styles.legend}>
      <ul className={styles.keys} aria-label="Marks">
        <li>
          <span className={styles.mark} data-state="ready" /> Complete
        </li>
        <li>
          <span className={styles.mark} data-state="incomplete" /> Incomplete: holes or bad tracks
        </li>
        <li>
          <span className={styles.mark} data-state="none" /> Not built
        </li>
      </ul>
      {/* Where the cells have no room for the names, the order of the marks tells them apart. */}
      <p className={styles.order}>Marks from the top: {active.join(', ')}.</p>
    </div>
  );
}

type PastDays = ReturnType<typeof usePastDays>;

function usePastDays() {
  return useInfiniteQuery(dayQueries.past(useDayRepository(), useToday()));
}

/** Loads the month before: by itself after a month with days, on the key after an empty one. */
function Earlier({ past }: { readonly past: PastDays }): ReactNode {
  const last = past.data?.pages.at(-1);
  const more = (): void => {
    void past.fetchNextPage();
  };
  if (past.isFetchNextPageError) {
    return (
      <Notice
        tone="danger"
        actions={
          <Button size="sm" onClick={more}>
            Try again
          </Button>
        }
      >
        Could not load an earlier month. {getErrorMessage(past.error)}
      </Notice>
    );
  }
  if (last !== undefined && last.days.length > 0) {
    return <LoadMore more loading={past.isFetchingNextPage} onMore={more} />;
  }
  return (
    <div className={styles.earlier}>
      <Button size="sm" disabled={past.isFetchingNextPage} focusableWhenDisabled onClick={more}>
        {past.isFetchingNextPage ? 'Loading' : 'Look a month further back'}
      </Button>
    </div>
  );
}

/** The days that are over, month by month: what each channel had, and the way to each day. */
export function ArchiveCalendar({ renderDayLink }: ArchiveCalendarProps): ReactNode {
  const past = usePastDays();
  const channels = useQuery(channelQueries.list(useChannelRepository()));
  const failed = [past, channels].find((query) => query.isError && query.data === undefined);
  if (failed !== undefined) {
    return (
      <ErrorState
        title="Could not load the archive"
        message={getErrorMessage(failed.error)}
        onRetry={() => {
          void past.refetch();
          void channels.refetch();
        }}
      />
    );
  }
  if (past.data === undefined || channels.data === undefined) {
    return <Spinner label="Loading the archive" />;
  }
  const list = channels.data.toSorted((a, b) => a.sortOrder - b.sortOrder);
  const nothing = past.data.pages.every(({ days }) => days.length === 0);
  return (
    <div className={styles.root}>
      {nothing ? (
        <EmptyState title="No past days to show">
          A day moves here when it is over, as it was planned. Nothing was built since{' '}
          {formatMonth(past.data.pages.at(-1)?.month ?? '')}.
        </EmptyState>
      ) : (
        <>
          <Legend channels={list} />
          {past.data.pages.map((month) => (
            <MonthGrid
              key={month.month}
              month={month}
              channels={list}
              renderDayLink={renderDayLink}
            />
          ))}
        </>
      )}
      <Earlier past={past} />
    </div>
  );
}
