import type { ChannelRules, DayId, DayRules, RuleWindow } from './rule';

/** Port for the rules of channels. A change at an old `version` fails with `stale_version`. */
export interface RulesRepository {
  /** The week, and the special dates from `since` (`YYYY-MM-DD`) on. */
  get(channelId: number, since: string): Promise<ChannelRules>;
  saveDay(
    channelId: number,
    day: DayId,
    version: number,
    windows: readonly RuleWindow[],
  ): Promise<DayRules>;
  /** Replaces the windows of other weekdays at once. */
  copyDay(
    channelId: number,
    from: { readonly day: number; readonly version: number },
    to: readonly { readonly day: number; readonly version: number }[],
  ): Promise<void>;
  /** A special date that starts as a copy of its weekday. */
  createDate(channelId: number, date: string): Promise<DayRules>;
  deleteDate(channelId: number, date: string, version: number): Promise<void>;
}
