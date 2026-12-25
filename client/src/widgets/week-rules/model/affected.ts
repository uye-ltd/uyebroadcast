import type { DaySummary } from '@/entities/day';
import type { ChannelRules, DayId } from '@/entities/rule';

const weekdayOf = (date: string): number => (new Date(date).getUTCDay() + 6) % 7;

/** The built dates of a channel that come from the changed rules; a special date hides its weekday. */
export function affectedDates(
  built: readonly DaySummary[],
  channelId: number,
  changed: readonly DayId[],
  rules: ChannelRules,
): readonly string[] {
  return built
    .filter((day) => day.channelId === channelId)
    .map(({ date }) => date)
    .filter((date) => {
      const special = rules.dates.some(({ day }) => day === date);
      return changed.includes(date) || (!special && changed.includes(weekdayOf(date)));
    });
}
