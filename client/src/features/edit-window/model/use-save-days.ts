import { useMutation, useQueryClient } from '@tanstack/react-query';

import { rulesKeys, useRulesRepository } from '@/entities/rule';
import type { DayChange, DayId } from '@/entities/rule';

export interface SaveReport {
  readonly saved: readonly DayId[];
  readonly failed: readonly { readonly day: DayId; readonly error: unknown }[];
}

/** Saves several days one by one and reports which of them were refused. */
export function useSaveDays(channelId: number) {
  const repository = useRulesRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['save-days', channelId],
    mutationFn: async (changes: readonly DayChange[]): Promise<SaveReport> => {
      const saved: DayId[] = [];
      const failed: { day: DayId; error: unknown }[] = [];
      for (const { day, version, windows } of changes) {
        try {
          await repository.saveDay(channelId, day, version, windows);
          saved.push(day);
        } catch (error) {
          failed.push({ day, error });
        }
      }
      // Read the week again before the report is acted on, so that versions are current.
      await client.invalidateQueries({ queryKey: rulesKeys.channel(channelId) });
      return { saved, failed };
    },
  });
}
