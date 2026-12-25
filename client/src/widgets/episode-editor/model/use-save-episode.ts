import { useMutation, useQueryClient } from '@tanstack/react-query';

import { episodeKeys, useEpisodeRepository } from '@/entities/episode';
import type { Episode, EpisodeRepository } from '@/entities/episode';
import type { DraftControl } from '@/shared/lib/draft';
import { useToast } from '@/shared/ui';

import { fieldsOf, keysOf, problemOf, valuesOf } from './episode-draft';
import type { EpisodeValues } from './episode-draft';

interface Save {
  readonly episode: Episode;
  readonly sent: EpisodeValues;
  readonly version: number;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Writes the tracklist and then the fields, each at the version the other left. `onStep` hears of
 * every write, so that a failure of the second one does not lose track of the first.
 */
async function write(
  repository: EpisodeRepository,
  { episode, sent, version }: Save,
  onStep: (saved: Episode) => void,
): Promise<{ readonly saved: Episode; readonly demoted: boolean }> {
  let saved = episode;
  let at = version;
  let demoted = false;
  if (!same(keysOf(sent), keysOf(valuesOf(episode)))) {
    const change = await repository.replaceTracks(episode.id, keysOf(sent), at);
    ({ episode: saved, demoted } = change);
    at = saved.version;
    onStep(saved);
  }
  const status = problemOf(sent, saved.slotMs) === null ? sent.status : 'draft';
  const fields = fieldsOf({ ...sent, status }, sent.number ?? saved.number);
  if (!same(fields, fieldsOf(valuesOf(saved), saved.number))) {
    saved = await repository.update(episode.id, fields, at);
    onStep(saved);
  }
  return { saved, demoted };
}

/** Saves the draft of an episode. */
export function useSaveEpisode(episode: Episode, draft: DraftControl<EpisodeValues>) {
  const repository = useEpisodeRepository();
  const client = useQueryClient();
  const toast = useToast();
  const key = episodeKeys.detail(episode.id);
  return useMutation({
    mutationKey: ['save-episode', episode.id],
    mutationFn: (sent: EpisodeValues) =>
      write(repository, { episode, sent, version: draft.version }, (saved) => {
        client.setQueryData(key, saved);
        draft.moveTo(valuesOf(saved), saved.version);
      }),
    onSuccess: async ({ saved, demoted }, sent) => {
      draft.moveTo(valuesOf(saved), saved.version, sent);
      toast(
        demoted || sent.status !== saved.status
          ? { title: 'Saved as a draft', description: problemOf(sent, saved.slotMs) ?? undefined }
          : { title: 'Saved' },
      );
      await client.invalidateQueries({ queryKey: episodeKeys.usage(episode.id) });
      await client.invalidateQueries({ queryKey: episodeKeys.lists() });
    },
    // A refused version shows as a conflict once the newer episode has been read.
    onError: () => client.invalidateQueries({ queryKey: key }),
  });
}
