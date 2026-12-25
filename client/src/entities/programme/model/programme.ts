export type StartMode = 'soft' | 'hard';

/** The editable fields of a programme. */
export interface ProgrammeData {
  readonly title: string;
  /** Empty: derived from the title when the programme is created, kept when it is changed. */
  readonly slug: string;
  readonly description: string;
  readonly color: string;
  readonly coverId: string | null;
  readonly durationMinutes: number;
  readonly startMode: StartMode;
}

/** A programme that episodes belong to. */
export interface Programme extends ProgrammeData {
  readonly id: string;
  readonly version: number;
  readonly archived: boolean;
}

export interface ProgrammeChange {
  readonly programme: Programme;
  /** Numbers of the episodes that no longer fit and returned to draft. */
  readonly demotedEpisodes: readonly number[];
}

export interface ProgrammeFilter {
  readonly q: string;
  /** `null` lists both. */
  readonly archived: boolean | null;
}

export interface ProgrammePage {
  readonly items: readonly Programme[];
  readonly nextCursor: string | null;
}

export const START_MODE_HINTS: Record<StartMode, string> = {
  soft: 'Soft: starts when the programme before it has finished its last track.',
  hard: 'Hard: starts exactly on time and cuts off whatever is playing.',
};
