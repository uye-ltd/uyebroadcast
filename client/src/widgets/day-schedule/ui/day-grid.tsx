import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import type { ChannelDay } from '@/entities/day';
import { formatTimeOfDay } from '@/shared/lib/time';
import { HourRuler, IconButton } from '@/shared/ui';

import { useDragScroll } from '../model/use-swap-drag';

import { ChannelColumn } from './channel-column';
import type { ColumnActions } from './channel-column';

import styles from './day-grid.module.css';

/** Pixels per hour, from compact to detailed. */
const SCALES = [48, 72, 120] as const;
export const NORMAL_SCALE = 1;

export interface DayGridProps {
  readonly channels: readonly ChannelDay[];
  readonly date: string;
  readonly today: string;
  /** Minute of the date it is now. */
  readonly minute: number;
  /** Index of the scale. */
  readonly scale: number;
  readonly onScale: (scale: number) => void;
  /** The channel shown on a narrow screen. */
  readonly selectedId: number | undefined;
  readonly actions: ColumnActions;
}

/** Channels side by side against the 24-hour ruler, with the line of now; scrolls by itself. */
export function DayGrid({
  channels,
  date,
  today,
  minute,
  scale,
  onScale,
  selectedId,
  actions,
}: DayGridProps): ReactNode {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const isToday = date === today;
  const hourHeight = SCALES[scale] ?? SCALES[NORMAL_SCALE];
  useDragScroll(box);
  // Today opens at now with more of what comes than of what is over; other dates keep the place, so that days can be compared.
  useEffect(() => {
    if (box.current !== null && line.current !== null) {
      box.current.scrollTop = line.current.offsetTop - box.current.clientHeight / 3;
    }
  }, [isToday, scale]);
  return (
    <div
      ref={box}
      className={styles.box}
      data-today={isToday || undefined}
      role="region"
      aria-label="Day by channels"
    >
      <div
        className={styles.grid}
        style={
          {
            '--hour': `${String(hourHeight)}px`,
            '--columns': channels.length,
            '--now': minute,
          } as CSSProperties
        }
      >
        <div className={styles.rulerColumn}>
          <div className={styles.corner}>
            <IconButton
              size="sm"
              icon="minus"
              label="Show more hours"
              disabled={scale === 0}
              onClick={() => {
                onScale(scale - 1);
              }}
            />
            <IconButton
              size="sm"
              icon="plus"
              label="Show more detail"
              disabled={scale === SCALES.length - 1}
              onClick={() => {
                onScale(scale + 1);
              }}
            />
          </div>
          <HourRuler playedUntil={minute} />
          {isToday && (
            <time className={styles.nowTime} dateTime={`${formatTimeOfDay(minute)}Z`}>
              {formatTimeOfDay(minute)}
            </time>
          )}
        </div>
        {channels.map((item) => (
          <ChannelColumn
            key={item.channel.id}
            item={item}
            date={date}
            today={today}
            minute={minute}
            hourHeight={hourHeight}
            selected={item.channel.id === selectedId}
            actions={actions}
          />
        ))}
        {isToday && <div ref={line} className={styles.nowLine} />}
      </div>
    </div>
  );
}
