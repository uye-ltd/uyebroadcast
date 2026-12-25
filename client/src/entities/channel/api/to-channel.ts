import type { ChannelOut } from '@/shared/api';

import type { Channel } from '../model/channel';

/** Maps a transport channel to the domain one. */
export const toChannel = (dto: ChannelOut): Channel => ({
  id: dto.id,
  title: dto.title,
  slug: dto.slug,
  color: dto.color,
  crossfadeSeconds: dto.crossfade_seconds,
  tags: dto.tags,
  sortOrder: dto.sort_order,
  version: dto.version,
  archived: dto.archived_at !== null,
});
