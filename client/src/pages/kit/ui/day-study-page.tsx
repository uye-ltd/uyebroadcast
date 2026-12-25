import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

import { formatTimeOfDay } from '@/shared/lib/time';
import { Badge, Button, IconButton, Page, SegmentedControl } from '@/shared/ui';

import { SAMPLE_CHANNELS, SAMPLE_NOW } from '../model/sample-day';

import { DayBlock } from './day-block';

import styles from './day-study-page.module.css';

const SCALES = [
  { value: 48, label: 'Compact' },
  { value: 72, label: 'Normal' },
  { value: 120, label: 'Detailed' },
];

// Two octaves make a day: noon starts the same pattern of long and short keys as midnight.
const SHORT_KEYS: ReadonlySet<number> = new Set([1, 3, 6, 8, 10]);
const HOURS = Array.from({ length: 24 }, (_, hour) => ({ hour, short: SHORT_KEYS.has(hour % 12) }));

/** Static study of the 24-hour grid; stage D4 builds the real one from it. */
export function DayStudyPage(): ReactNode {
  const [hourHeight, setHourHeight] = useState(72);
  const nowLine = useRef<HTMLDivElement>(null);
  useEffect(() => {
    nowLine.current?.scrollIntoView({ block: 'center' });
  }, [hourHeight]);
  const variables = {
    '--hour': `${String(hourHeight)}px`,
    '--columns': SAMPLE_CHANNELS.length,
    '--now': SAMPLE_NOW,
  } as CSSProperties;
  return (
    <Page
      title="Thursday 25 December"
      flush
      actions={
        <>
          <IconButton icon="chevron-left" label="Previous day" />
          <Button>Today</Button>
          <IconButton icon="chevron-right" label="Next day" />
          <SegmentedControl
            label="Scale"
            options={SCALES}
            value={hourHeight}
            onValueChange={setHourHeight}
          />
        </>
      }
    >
      <div className={styles.day} style={variables}>
        <div className={styles.corner} />
        {SAMPLE_CHANNELS.map((channel) => {
          const gaps = channel.blocks.filter((block) => block.programme === undefined).length;
          return (
            <header
              key={channel.number}
              className={styles.channel}
              style={{ '--channel': channel.color } as CSSProperties}
            >
              <h2 className={styles.name}>{channel.name}</h2>
              {gaps === 0 ? (
                <Badge tone="ok">Ready</Badge>
              ) : (
                <Badge tone="danger">Will not air: {gaps} gap</Badge>
              )}
            </header>
          );
        })}
        <ol className={styles.ruler} aria-label="Hours, UTC">
          {HOURS.map(({ hour, short }) => (
            <li
              key={hour}
              className={styles.hour}
              data-short={short || undefined}
              data-played={(hour + 1) * 60 <= SAMPLE_NOW || undefined}
            >
              {formatTimeOfDay(hour * 60)}
            </li>
          ))}
        </ol>
        {SAMPLE_CHANNELS.map((channel) => (
          <ol key={channel.number} className={styles.column} aria-label={channel.name}>
            {channel.blocks.map((block) => (
              <DayBlock key={block.start} block={block} now={SAMPLE_NOW} hourHeight={hourHeight} />
            ))}
          </ol>
        ))}
        <div ref={nowLine} className={styles.now}>
          <span className={styles.nowTime}>{formatTimeOfDay(SAMPLE_NOW)}</span>
        </div>
      </div>
    </Page>
  );
}
