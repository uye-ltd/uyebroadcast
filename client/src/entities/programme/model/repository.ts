import type {
  Programme,
  ProgrammeChange,
  ProgrammeData,
  ProgrammeFilter,
  ProgrammePage,
} from './programme';

/** Port for programmes. A change at an old `version` fails with `stale_version`. */
export interface ProgrammeRepository {
  list(
    filter: ProgrammeFilter,
    cursor: string | null,
    signal?: AbortSignal,
  ): Promise<ProgrammePage>;
  get(id: string): Promise<Programme>;
  create(data: ProgrammeData): Promise<Programme>;
  update(id: string, data: ProgrammeData, version: number): Promise<ProgrammeChange>;
  setArchived(id: string, archived: boolean): Promise<Programme>;
  remove(id: string, version: number): Promise<void>;
}
