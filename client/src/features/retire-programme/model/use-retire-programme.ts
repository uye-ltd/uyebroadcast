import { useMutation, useQueryClient } from '@tanstack/react-query';

import { programmeKeys, useProgrammeRepository } from '@/entities/programme';
import type { Programme } from '@/entities/programme';

/** Archives, restores, and deletes a programme. */
export function useRetireProgramme(programme: Programme, onDeleted: () => void) {
  const repository = useProgrammeRepository();
  const client = useQueryClient();
  const archive = useMutation({
    mutationKey: ['archive-programme', programme.id],
    mutationFn: (archived: boolean) => repository.setArchived(programme.id, archived),
    onSuccess: async (changed) => {
      client.setQueryData(programmeKeys.detail(programme.id), changed);
      await client.invalidateQueries({ queryKey: programmeKeys.lists() });
    },
  });
  const remove = useMutation({
    mutationKey: ['delete-programme', programme.id],
    mutationFn: () => repository.remove(programme.id, programme.version),
    onSuccess: async () => {
      onDeleted();
      client.removeQueries({ queryKey: programmeKeys.detail(programme.id) });
      await client.invalidateQueries({ queryKey: programmeKeys.lists() });
    },
    onError: () => client.invalidateQueries({ queryKey: programmeKeys.detail(programme.id) }),
  });
  return { archive, remove };
}
