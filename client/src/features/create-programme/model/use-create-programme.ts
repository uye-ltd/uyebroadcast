import { useMutation, useQueryClient } from '@tanstack/react-query';

import { programmeKeys, useProgrammeRepository } from '@/entities/programme';
import type { ProgrammeData } from '@/entities/programme';

/** Creates a programme and refreshes the lists. */
export function useCreateProgramme(onCreated: (programmeId: string) => void) {
  const repository = useProgrammeRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['create-programme'],
    mutationFn: (data: ProgrammeData) => repository.create(data),
    onSuccess: async (programme) => {
      await client.invalidateQueries({ queryKey: programmeKeys.lists() });
      onCreated(programme.id);
    },
  });
}
