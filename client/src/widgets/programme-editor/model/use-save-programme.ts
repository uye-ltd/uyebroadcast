import { useMutation, useQueryClient } from '@tanstack/react-query';

import { episodeKeys } from '@/entities/episode';
import { programmeKeys, useProgrammeRepository } from '@/entities/programme';
import type { Programme, ProgrammeData } from '@/entities/programme';
import type { DraftControl } from '@/shared/lib/draft';
import { useToast } from '@/shared/ui';

/** The editable fields of a programme. */
export const dataOf = (programme: Programme): ProgrammeData => ({
  title: programme.title,
  slug: programme.slug,
  description: programme.description,
  color: programme.color,
  coverId: programme.coverId,
  durationMinutes: programme.durationMinutes,
  startMode: programme.startMode,
});

/** Saves the draft at the version it started from. */
export function useSaveProgramme(id: string, draft: DraftControl<ProgrammeData>) {
  const repository = useProgrammeRepository();
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationKey: ['save-programme', id],
    mutationFn: (sent: ProgrammeData) => repository.update(id, sent, draft.version),
    onSuccess: async ({ programme, demotedEpisodes }, sent) => {
      client.setQueryData(programmeKeys.detail(id), programme);
      draft.moveTo(dataOf(programme), programme.version, sent);
      toast({
        title: 'Saved',
        description:
          demotedEpisodes.length === 0
            ? undefined
            : `No longer fitting the new length, back to draft: episodes ${demotedEpisodes.join(', ')}`,
      });
      await client.invalidateQueries({ queryKey: programmeKeys.lists() });
      await client.invalidateQueries({ queryKey: episodeKeys.all });
    },
    // A refused version shows as a conflict once the newer programme has been read.
    onError: () => client.invalidateQueries({ queryKey: programmeKeys.detail(id) }),
  });
}
