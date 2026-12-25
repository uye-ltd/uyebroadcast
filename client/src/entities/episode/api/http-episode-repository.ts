import { toTrack } from '@/entities/track/@x/episode';
import {
  episodesCreate,
  episodesGet,
  episodesList,
  episodesReplaceTracks,
  episodesUpdate,
  episodesUsage,
} from '@/shared/api';
import type { ApiClient, EpisodeOut, EpisodeSummaryOut } from '@/shared/api';

import type { Episode, EpisodeStatus, EpisodeSummary } from '../model/episode';
import type { EpisodeRepository } from '../model/repository';

const toEpisode = (dto: EpisodeOut): Episode => ({
  id: dto.id,
  programmeId: dto.programme_id,
  programmeTitle: dto.programme_title,
  number: dto.number,
  title: dto.title,
  description: dto.description,
  coverId: dto.cover_id,
  status: dto.status,
  version: dto.version,
  slotMs: dto.slot_ms,
  tracks: dto.tracks.map(toTrack),
});

const toSummary = (dto: EpisodeSummaryOut): EpisodeSummary => ({
  id: dto.id,
  programmeId: dto.programme_id,
  programmeTitle: dto.programme_title,
  number: dto.number,
  title: dto.title,
  status: dto.status,
  trackCount: dto.track_count,
  totalMs: dto.total_ms,
  slotMs: dto.slot_ms,
});

/** Episode repository backed by `/api/v1/episodes`. */
export function createHttpEpisodeRepository(client: ApiClient): EpisodeRepository {
  const options = { client, throwOnError: true as const };
  const path = (id: string) => ({ path: { episode_id: id } });
  const list = async (programmeId: string, cursor: string | null, status?: EpisodeStatus) => {
    const { data } = await episodesList({
      ...options,
      query: {
        programme_id: programmeId,
        ...(status === undefined ? {} : { status }),
        ...(cursor === null ? {} : { cursor }),
      },
    });
    return { items: data.items.map(toSummary), nextCursor: data.next_cursor };
  };
  return {
    list: (programmeId, cursor) => list(programmeId, cursor),
    listReady: (programmeId, cursor) => list(programmeId, cursor, 'ready'),
    hasReady: async (programmeId) => {
      const { data } = await episodesList({
        ...options,
        query: { programme_id: programmeId, status: 'ready', limit: 1 },
      });
      return data.items.length > 0;
    },
    get: async (id) => {
      const { data } = await episodesGet({ ...options, ...path(id) });
      return toEpisode(data);
    },
    create: async (programmeId) => {
      const { data } = await episodesCreate({ ...options, body: { programme_id: programmeId } });
      return toEpisode(data);
    },
    update: async (id, body, version) => {
      const { data } = await episodesUpdate({
        ...options,
        ...path(id),
        body: {
          number: body.number,
          title: body.title,
          description: body.description,
          cover_id: body.coverId,
          status: body.status,
          version,
        },
      });
      return toEpisode(data);
    },
    replaceTracks: async (id, keys, version) => {
      const { data } = await episodesReplaceTracks({
        ...options,
        ...path(id),
        body: { keys: [...keys], version },
      });
      return { episode: toEpisode(data), demoted: data.demoted };
    },
    usage: async (id) => {
      const { data } = await episodesUsage({ ...options, ...path(id) });
      return new Map(
        data.items.map((item) => [
          item.key,
          item.episodes.map((episode) => ({
            id: episode.id,
            programmeTitle: episode.programme_title,
            number: episode.number,
          })),
        ]),
      );
    },
  };
}
