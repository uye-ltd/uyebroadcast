import { readinessProblem } from '@/entities/episode';
import type { Episode, EpisodeData, EpisodeStatus } from '@/entities/episode';
import { appendTracks } from '@/features/edit-tracklist';
import type { TracklistItem } from '@/features/edit-tracklist';

/** What the editor of an episode holds before it is saved. */
export interface EpisodeValues {
  readonly number: number | null;
  readonly title: string;
  readonly description: string;
  readonly coverId: string | null;
  readonly status: EpisodeStatus;
  readonly items: readonly TracklistItem[];
}

export const valuesOf = (episode: Episode): EpisodeValues => ({
  number: episode.number,
  title: episode.title ?? '',
  description: episode.description,
  coverId: episode.coverId,
  status: episode.status,
  items: appendTracks([], episode.tracks),
});

export const keysOf = (values: EpisodeValues): readonly string[] =>
  values.items.map((item) => item.track.key);

/** Why the episode cannot be ready with these tracks; `null` if it can. */
export const problemOf = (values: EpisodeValues, slotMs: number): string | null =>
  readinessProblem(
    values.items.map((item) => item.track),
    slotMs,
  );

export const fieldsOf = (values: EpisodeValues, number: number): EpisodeData => ({
  number,
  title: values.title.trim() === '' ? null : values.title,
  description: values.description,
  coverId: values.coverId,
  status: values.status,
});
