import { useMutation, useQueryClient } from '@tanstack/react-query';

import { rulesKeys, useRulesRepository } from '@/entities/rule';

export function useCreateDate(channelId: number) {
  const repository = useRulesRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['create-date', channelId],
    mutationFn: (date: string) => repository.createDate(channelId, date),
    onSettled: () => client.invalidateQueries({ queryKey: rulesKeys.channel(channelId) }),
  });
}

export function useDeleteDate(channelId: number) {
  const repository = useRulesRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['delete-date', channelId],
    mutationFn: ({ date, version }: { date: string; version: number }) =>
      repository.deleteDate(channelId, date, version),
    onSettled: () => client.invalidateQueries({ queryKey: rulesKeys.channel(channelId) }),
  });
}
