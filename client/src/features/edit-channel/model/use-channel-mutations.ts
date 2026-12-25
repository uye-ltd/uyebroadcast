import { useMutation, useQueryClient } from '@tanstack/react-query';

import { channelKeys, useChannelRepository } from '@/entities/channel';
import type { Channel, ChannelData } from '@/entities/channel';

/** Creates the channel, or saves it at the version the edits started from. */
export function useSaveChannel(id: number | null) {
  const repository = useChannelRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['save-channel', id],
    mutationFn: ({ data, version }: { data: ChannelData; version: number }) =>
      id === null ? repository.create(data) : repository.update(id, data, version),
    // A refused version shows as a conflict once the newer channel has been read.
    onSettled: () => client.invalidateQueries({ queryKey: channelKeys.all }),
  });
}

/** Archives or restores a channel. */
export function useArchiveChannel() {
  const repository = useChannelRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['archive-channel'],
    mutationFn: ({ id, archived }: { id: number; archived: boolean }) =>
      repository.setArchived(id, archived),
    onSettled: () => client.invalidateQueries({ queryKey: channelKeys.all }),
  });
}

/** Moves a channel one place among `channels`, numbering them anew; each change is its own save. */
export function useMoveChannel() {
  const repository = useChannelRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['move-channel'],
    mutationFn: async ({
      channels,
      id,
      by,
    }: {
      channels: readonly Channel[];
      id: number;
      by: -1 | 1;
    }) => {
      const order = [...channels];
      const from = order.findIndex((channel) => channel.id === id);
      const [moved] = order.splice(from, 1);
      if (moved === undefined) {
        return;
      }
      order.splice(from + by, 0, moved);
      for (const [index, channel] of order.entries()) {
        if (channel.sortOrder !== index + 1) {
          await repository.update(
            channel.id,
            { ...channel, sortOrder: index + 1 },
            channel.version,
          );
        }
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: channelKeys.all }),
  });
}
