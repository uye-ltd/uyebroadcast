import type { Channel } from '@/entities/channel/@x/day';
import type { Track } from '@/entities/track/@x/day';
import type { Span } from '@/shared/lib/time';

export type StartMode = 'soft' | 'hard';

/** A copy of an episode at a time of a day. */
export interface Airing extends Span {
  readonly id: string;
  readonly startMode: StartMode;
  /** `null` once the programme is deleted; the titles are copies and stay. */
  readonly programmeId: string | null;
  readonly programmeTitle: string;
  readonly color: string;
  /** `null` once the episode is deleted. */
  readonly episodeId: string | null;
  readonly episodeNumber: number;
  readonly episodeTitle: string | null;
  /** Placed or changed by hand; a rebuild keeps it. */
  readonly manual: boolean;
  /** The episode has changed since it was copied. */
  readonly outdated: boolean;
  readonly trackCount: number;
  readonly slotMs: number;
  readonly totalMs: number;
  /** `totalMs` less the crossfades of the channel. */
  readonly effectiveMs: number;
}

/** An airing with the tracks it plays. */
export interface AiringDetail extends Airing {
  readonly tracks: readonly Track[];
}

/**
 * `uncovered`: no window of the rules. `no_episode`: a window that no episode could fill. `missed`:
 * the window had begun when the day was built. `removed`: an edit left the time empty.
 */
export type HoleReason = 'uncovered' | 'no_episode' | 'missed' | 'removed';

/** Minutes without an airing; a blocking hole keeps the day off the air. */
export interface Hole extends Span {
  readonly reason: HoleReason;
  readonly blocking: boolean;
}

export type DayWarningCode =
  'no_tracks' | 'unknown_durations' | 'too_short' | 'short_with_crossfade';

/** What is wrong with the tracks of an airing. */
export interface DayWarning {
  readonly code: DayWarningCode;
  readonly airingId: string;
  readonly blocking: boolean;
}

/** Whose day it is, and when. */
export interface DayRef {
  readonly channelId: number;
  /** `YYYY-MM-DD`, UTC. */
  readonly date: string;
}

/** What a channel airs on a UTC date. */
export interface Day extends DayRef {
  readonly ready: boolean;
  readonly version: number;
  /** The last version given to the radio, which keeps playing it; `null` if there was none. */
  readonly sentVersion: number | null;
  readonly updatedAt: string;
  readonly updatedBy: string;
  readonly airings: readonly Airing[];
  readonly holes: readonly Hole[];
  readonly warnings: readonly DayWarning[];
}

export interface ChannelDay {
  readonly channel: Channel;
  /** `null` when the day was never built. */
  readonly day: Day | null;
}

/** One date on every channel. */
export interface DateSchedule {
  readonly date: string;
  /** How far the clock of the server is ahead of this one, in milliseconds. */
  readonly clockOffsetMs: number;
  readonly channels: readonly ChannelDay[];
}

/** The state of a built day. */
export interface DaySummary extends DayRef {
  readonly ready: boolean;
}

/** `#18 Low tide`, or `#18` for an episode without a title. */
export const episodeName = ({
  episodeNumber,
  episodeTitle,
}: Pick<Airing, 'episodeNumber' | 'episodeTitle'>): string =>
  episodeTitle === null ? `#${String(episodeNumber)}` : `#${String(episodeNumber)} ${episodeTitle}`;
