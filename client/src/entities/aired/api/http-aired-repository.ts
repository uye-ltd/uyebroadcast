import { airedList } from '@/shared/api';
import type { AiredOut, ApiClient } from '@/shared/api';

import type { Play } from '../model/aired';
import type { AiredRepository } from '../model/repository';

const toPlay = (dto: AiredOut): Play => ({
  id: dto.id,
  channelId: dto.channel_id,
  startedAt: dto.started_at,
  airingId: dto.airing_id,
  trackKey: dto.track_key,
  title: dto.title,
  artist: dto.artist,
  programmeTitle: dto.programme?.title ?? null,
  episodeNumber: dto.episode?.number ?? null,
  episodeTitle: dto.episode?.title ?? null,
});

/** Log repository backed by `/api/v1/aired`. */
export function createHttpAiredRepository(client: ApiClient): AiredRepository {
  return {
    list: async ({ channelId, since, until, trackKey }, cursor, limit) => {
      const { data } = await airedList({
        client,
        throwOnError: true,
        query: {
          ...(channelId === undefined ? {} : { channel_id: channelId }),
          ...(since === undefined ? {} : { since }),
          ...(until === undefined ? {} : { until }),
          ...(trackKey === undefined ? {} : { track_key: trackKey }),
          ...(cursor === null ? {} : { cursor }),
          ...(limit === undefined ? {} : { limit }),
        },
      });
      return { items: data.items.map(toPlay), nextCursor: data.next_cursor };
    },
  };
}
