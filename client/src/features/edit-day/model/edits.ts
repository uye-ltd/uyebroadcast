import { episodeName } from '@/entities/day';
import type { Airing, Day, DayRef, DayRepository, NewAiring, Slot } from '@/entities/day';
import type { Programme } from '@/entities/programme';
import { formatSpan, formatTimeOfDay } from '@/shared/lib/time';

/** One change of a day, which one request makes. */
export type DayEdit =
  | { readonly type: 'insert'; readonly airing: NewAiring }
  | { readonly type: 'remove'; readonly airingId: string }
  | { readonly type: 'move'; readonly airingId: string; readonly slot: Slot }
  | { readonly type: 'swap'; readonly airingId: string; readonly withId: string }
  | { readonly type: 'episode'; readonly airingId: string; readonly episodeId: string }
  | {
      readonly type: 'tracks';
      readonly airingId: string;
      readonly keys: readonly string[];
      /** The tracks before the change. */
      readonly previous: readonly string[];
    }
  | { readonly type: 'refresh'; readonly airingId: string }
  | { readonly type: 'rebuild'; readonly keepManual: boolean };

/** A change of an airing that is in the day. */
type AiringEdit = Extract<DayEdit, { readonly airingId: string }>;

function applyToAiring(
  repository: DayRepository,
  ref: DayRef,
  version: number,
  edit: AiringEdit,
): Promise<Day> {
  switch (edit.type) {
    case 'remove':
      return repository.remove(ref, version, edit.airingId);
    case 'move':
      return repository.changeSlot(ref, version, edit.airingId, edit.slot);
    case 'swap':
      return repository.swap(ref, version, edit.airingId, edit.withId);
    case 'episode':
      return repository.replaceEpisode(ref, version, edit.airingId, edit.episodeId);
    case 'tracks':
      return repository.replaceTracks(ref, version, edit.airingId, edit.keys);
    case 'refresh':
      return repository.refresh(ref, version, edit.airingId);
  }
}

/** Makes the change at a version of the day. */
export function applyEdit(
  repository: DayRepository,
  ref: DayRef,
  version: number,
  edit: DayEdit,
): Promise<Day> {
  if (edit.type === 'insert') {
    return repository.insert(ref, version, edit.airing);
  }
  return edit.type === 'rebuild'
    ? repository.rebuild(ref, version, edit.keepManual)
    : applyToAiring(repository, ref, version, edit);
}

const find = (day: Day, id: string): Airing | undefined =>
  day.airings.find((airing) => airing.id === id);

/** The airing that `after` has and `before` does not. */
const added = (before: Day, after: Day): Airing | undefined =>
  after.airings.find(({ id }) => find(before, id) === undefined);

/**
 * Whether scheduling the episode again gives the same airing. After a change by hand its tracks may
 * be its own, and an outdated copy cannot be made again.
 */
function isPlainCopy(airing: Airing, programmes: readonly Programme[]): boolean {
  const programme = programmes.find(({ id }) => id === airing.programmeId);
  return (
    !airing.manual &&
    !airing.outdated &&
    programme?.archived === false &&
    programme.startMode === airing.startMode
  );
}

/** Puts a removed airing or episode back, if that restores what was there. */
function restore(
  edit: Extract<DayEdit, { readonly type: 'remove' | 'episode' }>,
  before: Day,
  programmes: readonly Programme[],
): DayEdit | null {
  const airing = find(before, edit.airingId);
  if (airing === undefined || airing.episodeId === null || !isPlainCopy(airing, programmes)) {
    return null;
  }
  const { id, episodeId, start, end } = airing;
  return edit.type === 'remove'
    ? { type: 'insert', airing: { episodeId, start, end, replaces: [] } }
    : { type: 'episode', airingId: id, episodeId };
}

/** Moves an airing back to the time it had. */
function moveBack(airingId: string, before: Day): DayEdit | null {
  const airing = find(before, airingId);
  if (airing === undefined) {
    return null;
  }
  const { start, end, startMode } = airing;
  return { type: 'move', airingId, slot: { start, end, startMode } };
}

/** Takes an added airing out again, unless others were deleted for it. */
function takeOut({ replaces }: NewAiring, before: Day, after: Day): DayEdit | null {
  const airing = added(before, after);
  return airing === undefined || replaces.length > 0
    ? null
    : { type: 'remove', airingId: airing.id };
}

function inverseOfAiringEdit(
  edit: AiringEdit,
  before: Day,
  programmes: readonly Programme[],
): DayEdit | null {
  switch (edit.type) {
    case 'swap':
      return edit;
    case 'tracks':
      return { ...edit, keys: edit.previous, previous: edit.keys };
    case 'move':
      return moveBack(edit.airingId, before);
    case 'remove':
    case 'episode':
      return restore(edit, before, programmes);
    case 'refresh':
      return null;
  }
}

/** The change that takes `edit` back in one request, or `null` if none restores the day. */
export function inverseOf(
  edit: DayEdit,
  before: Day,
  after: Day,
  programmes: readonly Programme[],
): DayEdit | null {
  if (edit.type === 'rebuild') {
    return null;
  }
  return edit.type === 'insert'
    ? takeOut(edit.airing, before, after)
    : inverseOfAiringEdit(edit, before, programmes);
}

const nameOf = (airing: Airing | undefined): string =>
  airing === undefined ? 'airing' : `${airing.programmeTitle} ${episodeName(airing)}`;

function describeAiringEdit(edit: AiringEdit, before: Day, after: Day): string {
  const was = nameOf(find(before, edit.airingId));
  const now = nameOf(find(after, edit.airingId));
  switch (edit.type) {
    case 'remove':
      return `Deleted ${was}`;
    case 'move':
      return `Set ${now} to ${formatSpan(edit.slot)}`;
    case 'swap':
      return `Swapped ${was} and ${nameOf(find(before, edit.withId))}`;
    case 'episode':
      return `Replaced ${was} with ${now}`;
    case 'tracks':
      return `Changed the tracks of ${now}`;
    case 'refresh':
      return `Updated ${now} from its episode`;
  }
}

/** What was done, in the words of the key that did it. */
export function describeEdit(edit: DayEdit, before: Day, after: Day): string {
  if (edit.type === 'rebuild') {
    return 'Rebuilt the day';
  }
  return edit.type === 'insert'
    ? `Added ${nameOf(added(before, after))} at ${formatTimeOfDay(edit.airing.start)}`
    : describeAiringEdit(edit, before, after);
}
