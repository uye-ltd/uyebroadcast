import {
  channelsArchive,
  channelsCreate,
  channelsList,
  channelsUnarchive,
  channelsUpdate,
} from '@/shared/api';
import type { ApiClient, ChannelIn } from '@/shared/api';

import type { ChannelData } from '../model/channel';
import type { ChannelRepository } from '../model/repository';

import { toChannel } from './to-channel';

const toBody = (data: ChannelData): ChannelIn => ({
  title: data.title,
  slug: data.slug === '' ? null : data.slug,
  color: data.color,
  crossfade_seconds: data.crossfadeSeconds,
  tags: [...data.tags],
  sort_order: data.sortOrder,
});

/** Channel repository backed by `/api/v1/channels`. */
export function createHttpChannelRepository(client: ApiClient): ChannelRepository {
  const options = { client, throwOnError: true as const };
  return {
    list: async () => {
      const { data } = await channelsList(options);
      return data.items.map(toChannel);
    },
    create: async (body) => {
      const { data } = await channelsCreate({ ...options, body: toBody(body) });
      return toChannel(data);
    },
    update: async (id, body, version) => {
      const { data } = await channelsUpdate({
        ...options,
        path: { channel_id: id },
        body: { ...toBody(body), version },
      });
      return toChannel(data);
    },
    setArchived: async (id, archived) => {
      const run = archived ? channelsArchive : channelsUnarchive;
      const { data } = await run({ ...options, path: { channel_id: id } });
      return toChannel(data);
    },
  };
}
