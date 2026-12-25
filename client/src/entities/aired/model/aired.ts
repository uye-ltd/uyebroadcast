/** A track that went on air, as the radio reported it. */
export interface Play {
  readonly id: string;
  readonly channelId: number;
  /** ISO time in UTC. */
  readonly startedAt: string;
  /** `null` for the rotation of the radio, outside the schedule. */
  readonly airingId: string | null;
  readonly trackKey: string | null;
  readonly title: string;
  readonly artist: string;
  /** `null` outside the schedule, or when the airing is no longer known. */
  readonly programmeTitle: string | null;
  readonly episodeNumber: number | null;
  readonly episodeTitle: string | null;
}

export interface PlayPage {
  readonly items: readonly Play[];
  readonly nextCursor: string | null;
}

/** What of the log is wanted; an absent field does not narrow it. */
export interface PlayFilters {
  readonly channelId?: number | undefined;
  /** UTC dates, both included. */
  readonly since?: string | undefined;
  readonly until?: string | undefined;
  readonly trackKey?: string | undefined;
}
