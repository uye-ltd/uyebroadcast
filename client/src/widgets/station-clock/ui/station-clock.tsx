import type { ReactNode } from 'react';

import { useNow } from '@/shared/lib/time';

import styles from './station-clock.module.css';

const time = (date: Date, timeZone: string | undefined, seconds: boolean): string =>
  new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
    ...(timeZone === undefined ? {} : { timeZone }),
  }).format(date);

/** Time of the station, which is UTC, and the editor's own time when it differs. */
export function StationClock(): ReactNode {
  const now = new Date(useNow());
  return (
    <div className={styles.clock}>
      <time dateTime={now.toISOString()} className={styles.station}>
        {time(now, 'UTC', true)}
      </time>
      <span className={styles.zone}>UTC</span>
      {now.getTimezoneOffset() !== 0 && (
        <span className={styles.local}>{time(now, undefined, false)} your time</span>
      )}
    </div>
  );
}
