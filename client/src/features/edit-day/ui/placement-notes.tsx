import type { ReactNode } from 'react';

import { episodeName } from '@/entities/day';
import type { Airing } from '@/entities/day';
import { formatSpan } from '@/shared/lib/time';
import type { Span } from '@/shared/lib/time';
import { Notice } from '@/shared/ui';

import styles from './edit-day.module.css';

const lineOf = (airing: Airing): string =>
  `${formatSpan(airing)} ${airing.programmeTitle} ${episodeName(airing)}`;

/** Airings one under another, under a line that says what happens to them. */
export function AiringLines({
  title,
  airings,
}: {
  readonly title: string;
  readonly airings: readonly Airing[];
}): ReactNode {
  return (
    <>
      {title}
      <ul className={styles.list}>
        {airings.map((airing) => (
          <li key={airing.id}>{lineOf(airing)}</li>
        ))}
      </ul>
    </>
  );
}

/** Says which time an edit leaves empty and what that does to the day. */
export function EmptiedNote({ spans }: { readonly spans: readonly Span[] }): ReactNode {
  return spans.length === 0 ? null : (
    <Notice tone="warning">
      Leaves {spans.map(formatSpan).join(', ')} empty. The day does not go on air until that is
      filled.
    </Notice>
  );
}
