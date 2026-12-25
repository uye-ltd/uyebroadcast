import { useMutation, useQueryClient } from '@tanstack/react-query';

import { episodeKeys, useEpisodeRepository } from '@/entities/episode';

/** Creates an empty draft with the next number of the programme. */
export function useCreateEpisode(programmeId: string, onCreated: (episodeId: string) => void) {
  const repository = useEpisodeRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['create-episode', programmeId],
    mutationFn: () => repository.create(programmeId),
    onSuccess: async (episode) => {
      await client.invalidateQueries({ queryKey: episodeKeys.lists() });
      onCreated(episode.id);
    },
  });
}
