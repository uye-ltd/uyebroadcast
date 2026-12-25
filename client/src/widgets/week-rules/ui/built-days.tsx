import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { dayQueries, MAX_DAYS_AHEAD, useDayRepository } from '@/entities/day';
import type { ChannelRules, DayId } from '@/entities/rule';
import { addDays, formatShortDate } from '@/shared/lib/time';
import { Notice } from '@/shared/ui';

import { affectedDates } from '../model/affected';

import styles from './week-rules.module.css';

/** Draws a link to a day of a channel on the Schedule screen. */
export type ScheduleLink = (
  day: { readonly date: string; readonly channel: number },
  text: string,
) => ReactNode;

/** Says that the rules are saved, and which built days still have the old ones. */
export function BuiltDays({
  channelId,
  changed,
  rules,
  today,
  renderLink,
}: {
  readonly channelId: number;
  readonly changed: readonly DayId[];
  readonly rules: ChannelRules;
  readonly today: string;
  readonly renderLink: ScheduleLink;
}): ReactNode {
  const built = useQuery(
    dayQueries.calendar(useDayRepository(), today, addDays(today, MAX_DAYS_AHEAD)),
  );
  if (built.data === undefined) {
    return (
      <Notice
        actions={
          built.isError
            ? renderLink({ date: today, channel: channelId }, 'Open Schedule')
            : undefined
        }
      >
        Saved. Days already built do not change by themselves.
      </Notice>
    );
  }
  const dates = affectedDates(built.data, channelId, changed, rules);
  return dates.length === 0 ? (
    <Notice>Saved. No day has been built from these rules yet, so there is nothing to redo.</Notice>
  ) : (
    <Notice
      actions={
        <ul className={styles.links}>
          {dates.map((date) => (
            <li key={date}>
              {renderLink({ date, channel: channelId }, `Open ${formatShortDate(date)}`)}
            </li>
          ))}
        </ul>
      }
    >
      Saved. Days already built do not change by themselves: rebuild them to use the new rules.
    </Notice>
  );
}
