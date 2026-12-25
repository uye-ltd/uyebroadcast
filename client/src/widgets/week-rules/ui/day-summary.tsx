import type { ReactNode } from 'react';

import type { Programme } from '@/entities/programme';
import type { DayRules } from '@/entities/rule';
import { formatSpan } from '@/shared/lib/time';
import { Button, Notice } from '@/shared/ui';

import { dayList, sharedGaps, warningTexts } from '../model/summary';
import type { SharedGap } from '../model/summary';

import styles from './week-rules.module.css';

/** What keeps days off the air, each gap a key that fills it, and the troubled programmes. */
export function DaySummary({
  days,
  programmes,
  onFill,
}: {
  readonly days: readonly DayRules[];
  readonly programmes: readonly Programme[];
  readonly onFill: (gap: SharedGap) => void;
}): ReactNode {
  const gaps = sharedGaps(days);
  const warnings = warningTexts(days, programmes);
  const off = days.filter((rules) => rules.gaps.length > 0).length;
  return (
    <>
      {gaps.length > 0 && (
        <section className={styles.gaps} aria-labelledby="gaps-heading">
          <h2 id="gaps-heading" className={styles.heading}>
            {days.length === 1
              ? 'This day will not air: hours are empty'
              : `${String(off)} of ${String(days.length)} days will not air: hours are empty`}
          </h2>
          <ul className={styles.keys}>
            {gaps.map((gap) => (
              <li key={formatSpan(gap)}>
                <Button
                  size="sm"
                  onClick={() => {
                    onFill(gap);
                  }}
                >
                  Fill {formatSpan(gap)}
                  {days.length > 1 && `, ${dayList(gap.days)}`}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {warnings.length > 0 && <Notice tone="warning">{warnings.join(' ')}</Notice>}
    </>
  );
}
