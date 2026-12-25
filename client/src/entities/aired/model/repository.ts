import type { PlayFilters, PlayPage } from './aired';

/** Port for the log of what went on air. */
export interface AiredRepository {
  /** One page, the newest first. */
  list(filters: PlayFilters, cursor: string | null, limit?: number): Promise<PlayPage>;
}
