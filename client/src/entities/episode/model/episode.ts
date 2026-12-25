import type { Track } from '@/entities/track/@x/episode';

export type EpisodeStatus = 'draft' | 'ready';

/** An episode in a list, with its totals. */
export interface EpisodeSummary {
  readonly id: string;
  readonly programmeId: string;
  readonly programmeTitle: string;
  readonly number: number;
  readonly title: string | null;
  readonly status: EpisodeStatus;
  readonly trackCount: number;
  readonly totalMs: number;
  readonly slotMs: number;
}

/** An episode with its tracks. */
export interface Episode {
  readonly id: string;
  readonly programmeId: string;
  readonly programmeTitle: string;
  readonly number: number;
  readonly title: string | null;
  readonly description: string;
  readonly coverId: string | null;
  readonly status: EpisodeStatus;
  readonly version: number;
  readonly slotMs: number;
  readonly tracks: readonly Track[];
}

/** The editable fields of an episode besides its tracks. */
export interface EpisodeData {
  readonly number: number;
  readonly title: string | null;
  readonly description: string;
  readonly coverId: string | null;
  readonly status: EpisodeStatus;
}

export interface EpisodeChange {
  readonly episode: Episode;
  /** The change returned a ready episode to draft. */
  readonly demoted: boolean;
}

/** Another episode that holds a track. */
export interface EpisodeRef {
  readonly id: string;
  readonly programmeTitle: string;
  readonly number: number;
}

/** Track key to the other episodes that hold it. */
export type TrackUsage = ReadonlyMap<string, readonly EpisodeRef[]>;

export interface EpisodePage {
  readonly items: readonly EpisodeSummary[];
  readonly nextCursor: string | null;
}

/** An episode may be this much shorter than its slot; white noise fills the end. */
export const NOISE_LIMIT_MS = 5 * 60 * 1000;

export const MAX_TRACKS = 1000;

/** Length of the tracks whose duration is known. */
export const totalDuration = (tracks: readonly Track[]): number =>
  tracks.reduce((total, track) => total + (track.durationMs ?? 0), 0);

/** Why the tracks may not go on air, in words; `null` if they may. The server has the same rule. */
export function readinessProblem(tracks: readonly Track[], slotMs: number): string | null {
  if (tracks.length === 0) {
    return 'Add at least one track.';
  }
  const unknown = tracks.filter((track) => track.durationMs === null).length;
  if (unknown > 0) {
    return unknown === 1
      ? 'One track has no duration.'
      : `${String(unknown)} tracks have no duration.`;
  }
  return totalDuration(tracks) < slotMs - NOISE_LIMIT_MS
    ? 'The tracks are more than 5 minutes short of the slot.'
    : null;
}
