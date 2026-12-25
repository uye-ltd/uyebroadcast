import { useMutation, useQueryClient } from '@tanstack/react-query';

import { rulesKeys, useRulesRepository } from '@/entities/rule';
import type { DayRules } from '@/entities/rule';

/** Replaces the windows of other weekdays with those of `from`, all at once. */
export function useCopyDay(channelId: number) {
  const repository = useRulesRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['copy-day', channelId],
    mutationFn: ({ from, to }: { from: DayRules; to: readonly DayRules[] }) =>
      repository.copyDay(
        channelId,
        { day: Number(from.day), version: from.version },
        to.map(({ day, version }) => ({ day: Number(day), version })),
      ),
    onSettled: () => client.invalidateQueries({ queryKey: rulesKeys.channel(channelId) }),
  });
}
