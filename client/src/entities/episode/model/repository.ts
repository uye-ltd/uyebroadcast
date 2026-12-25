import type { Episode, EpisodeChange, EpisodeData, EpisodePage, TrackUsage } from './episode';

/** Port for episodes. A change at an old `version` fails with `stale_version`. */
export interface EpisodeRepository {
  /** Episodes of a programme, the newest first. */
  list(programmeId: string, cursor: string | null): Promise<EpisodePage>;
  /** Those that may go on air. */
  listReady(programmeId: string, cursor: string | null): Promise<EpisodePage>;
  get(id: string): Promise<Episode>;
  /** Whether the programme has an episode that may go on air. */
  hasReady(programmeId: string): Promise<boolean>;
  /** An empty draft with the next number. */
  create(programmeId: string): Promise<Episode>;
  update(id: string, data: EpisodeData, version: number): Promise<Episode>;
  replaceTracks(id: string, keys: readonly string[], version: number): Promise<EpisodeChange>;
  usage(id: string): Promise<TrackUsage>;
}
