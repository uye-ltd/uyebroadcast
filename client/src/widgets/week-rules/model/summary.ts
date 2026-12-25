import type { Programme } from '@/entities/programme';
import { shortDayName } from '@/entities/rule';
import type { DayId, DayRules, RuleWarningCode } from '@/entities/rule';
import type { Span } from '@/shared/lib/time';

/** Empty time that several days share. */
export interface SharedGap extends Span {
  readonly days: readonly DayId[];
}

export function sharedGaps(days: readonly DayRules[]): readonly SharedGap[] {
  const found = new Map<string, SharedGap>();
  for (const { day, gaps } of days) {
    for (const { start, end } of gaps) {
      const key = `${String(start)}-${String(end)}`;
      found.set(key, { start, end, days: [...(found.get(key)?.days ?? []), day] });
    }
  }
  return [...found.values()].toSorted((a, b) => a.start - b.start || a.end - b.end);
}

export const dayList = (days: readonly DayId[]): string =>
  days.length === 7 ? 'every day' : days.map((day) => shortDayName(day)).join(', ');

const WARNINGS: Record<RuleWarningCode, string> = {
  no_ready_episodes: 'has no ready episodes',
  programme_archived: 'is archived',
};

/** One sentence per troubled programme. */
export function warningTexts(
  days: readonly DayRules[],
  programmes: readonly Programme[],
): readonly string[] {
  const texts = days
    .flatMap(({ warnings }) => warnings)
    .map(({ code, programmeId }) => {
      const title = programmes.find((programme) => programme.id === programmeId)?.title;
      return `${title ?? 'A programme'} ${WARNINGS[code]}.`;
    });
  return [...new Set(texts)];
}
