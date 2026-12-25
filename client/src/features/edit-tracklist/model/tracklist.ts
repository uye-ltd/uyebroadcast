import type { Track } from '@/entities/track';

/** A place in a tracklist; `id` tells apart repeats of one track. */
export interface TracklistItem {
  readonly id: string;
  readonly track: Track;
}

/** Appends tracks, giving each the first free ID of its key, so IDs survive a save. */
export function appendTracks(
  items: readonly TracklistItem[],
  tracks: readonly Track[],
): readonly TracklistItem[] {
  const taken = new Set(items.map((item) => item.id));
  const added = tracks.map((track) => {
    let occurrence = 1;
    while (taken.has(`${track.key}#${String(occurrence)}`)) {
      occurrence += 1;
    }
    const id = `${track.key}#${String(occurrence)}`;
    taken.add(id);
    return { id, track };
  });
  return [...items, ...added];
}

/** Moves the item at `from` so that it ends up at `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): readonly T[] {
  const item = items[from];
  if (item === undefined || to < 0 || to >= items.length) {
    return items;
  }
  const rest = items.toSpliced(from, 1);
  return rest.toSpliced(to, 0, item);
}

/** For each place, the position of the first occurrence of its track if this is a repeat. */
export function repeatsOf(items: readonly TracklistItem[]): readonly (number | null)[] {
  const first = new Map<string, number>();
  return items.map(({ track }, index) => {
    const found = first.get(track.key);
    if (found === undefined) {
      first.set(track.key, index + 1);
      return null;
    }
    return found;
  });
}
