import type { Span } from '@/shared/lib/time';

import type { AiringDetail, DateSchedule, Day, DayRef, DaySummary, StartMode } from './day';

export interface NewAiring extends Span {
  readonly episodeId: string;
  /** Airings that may be removed to make room. */
  readonly replaces: readonly string[];
}

export interface Slot extends Span {
  readonly startMode: StartMode;
}

/**
 * Port for days. Every change at an old `version` fails with `stale_version`, raises the version by
 * one, and is sent to the radio at once if the day is ready.
 */
export interface DayRepository {
  /** The day of every channel. */
  getDate(date: string): Promise<DateSchedule>;
  /** The built days between two dates, both included. */
  calendar(since: string, until: string): Promise<readonly DaySummary[]>;
  getAiring(ref: DayRef, airingId: string): Promise<AiringDetail>;
  build(ref: DayRef): Promise<Day>;
  rebuild(ref: DayRef, version: number, keepManual: boolean): Promise<Day>;
  insert(ref: DayRef, version: number, airing: NewAiring): Promise<Day>;
  remove(ref: DayRef, version: number, airingId: string): Promise<Day>;
  changeSlot(ref: DayRef, version: number, airingId: string, slot: Slot): Promise<Day>;
  /** Exchanges two airings; those between them shift when the lengths differ. */
  swap(ref: DayRef, version: number, airingId: string, withId: string): Promise<Day>;
  replaceEpisode(ref: DayRef, version: number, airingId: string, episodeId: string): Promise<Day>;
  replaceTracks(
    ref: DayRef,
    version: number,
    airingId: string,
    keys: readonly string[],
  ): Promise<Day>;
  /** Copies the episode into the airing again. */
  refresh(ref: DayRef, version: number, airingId: string): Promise<Day>;
  /** Sends every ready day from today on to the radio again. */
  send(): Promise<void>;
}
