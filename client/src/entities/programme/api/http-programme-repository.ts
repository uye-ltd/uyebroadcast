import {
  programmesArchive,
  programmesCreate,
  programmesDelete,
  programmesGet,
  programmesList,
  programmesUnarchive,
  programmesUpdate,
} from '@/shared/api';
import type { ApiClient, ProgrammeIn, ProgrammeOut } from '@/shared/api';

import type { Programme, ProgrammeData } from '../model/programme';
import type { ProgrammeRepository } from '../model/repository';

const toProgramme = (dto: ProgrammeOut): Programme => ({
  id: dto.id,
  title: dto.title,
  slug: dto.slug,
  description: dto.description,
  color: dto.color,
  coverId: dto.cover_id,
  durationMinutes: dto.duration_minutes,
  startMode: dto.start_mode,
  version: dto.version,
  archived: dto.archived_at !== null,
});

const toBody = (data: ProgrammeData): ProgrammeIn => ({
  title: data.title,
  slug: data.slug === '' ? null : data.slug,
  description: data.description,
  color: data.color,
  cover_id: data.coverId,
  duration_minutes: data.durationMinutes,
  start_mode: data.startMode,
});

/** Programme repository backed by `/api/v1/programmes`. */
export function createHttpProgrammeRepository(client: ApiClient): ProgrammeRepository {
  const options = { client, throwOnError: true as const };
  return {
    list: async (filter, cursor, signal) => {
      const { data } = await programmesList({
        ...options,
        ...(signal === undefined ? {} : { signal }),
        query: {
          ...(filter.q === '' ? {} : { q: filter.q }),
          ...(filter.archived === null ? {} : { archived: filter.archived }),
          ...(cursor === null ? {} : { cursor }),
        },
      });
      return { items: data.items.map(toProgramme), nextCursor: data.next_cursor };
    },
    get: async (id) => {
      const { data } = await programmesGet({ ...options, path: { programme_id: id } });
      return toProgramme(data);
    },
    create: async (body) => {
      const { data } = await programmesCreate({ ...options, body: toBody(body) });
      return toProgramme(data);
    },
    update: async (id, body, version) => {
      const { data } = await programmesUpdate({
        ...options,
        path: { programme_id: id },
        body: { ...toBody(body), version },
      });
      return { programme: toProgramme(data), demotedEpisodes: data.demoted_episodes };
    },
    setArchived: async (id, archived) => {
      const run = archived ? programmesArchive : programmesUnarchive;
      const { data } = await run({ ...options, path: { programme_id: id } });
      return toProgramme(data);
    },
    remove: async (id, version) => {
      await programmesDelete({ ...options, path: { programme_id: id }, query: { version } });
    },
  };
}
