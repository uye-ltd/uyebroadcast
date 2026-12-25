import { toChannel } from '@/entities/channel/@x/day';
import { toTrack } from '@/entities/track/@x/day';
import {
  daysBuild,
  daysCalendar,
  daysChangeSlot,
  daysDeleteAiring,
  daysGetAiring,
  daysGetDate,
  daysInsertAiring,
  daysRebuild,
  daysRefreshAiring,
  daysReplaceEpisode,
  daysReplaceTracks,
  daysSend,
  daysSwapAirings,
} from '@/shared/api';
import type { AiringOut, ApiClient, DayOut } from '@/shared/api';

import type { Airing, Day, DayRef } from '../model/day';
import type { DayRepository } from '../model/repository';

const toAiring = (dto: AiringOut): Airing => ({
  id: dto.id,
  start: dto.start_minute,
  end: dto.end_minute,
  startMode: dto.start_mode,
  programmeId: dto.programme_id,
  programmeTitle: dto.programme_title,
  color: dto.color,
  episodeId: dto.episode_id,
  episodeNumber: dto.episode_number,
  episodeTitle: dto.episode_title,
  manual: dto.manual,
  outdated: dto.outdated,
  trackCount: dto.track_count,
  slotMs: dto.slot_ms,
  totalMs: dto.total_ms,
  effectiveMs: dto.effective_ms,
});

const toDay = (dto: DayOut): Day => ({
  channelId: dto.channel_id,
  date: dto.date,
  ready: dto.status === 'ready',
  version: dto.version,
  sentVersion: dto.sent_version,
  updatedAt: dto.updated_at,
  updatedBy: dto.updated_by,
  airings: dto.airings.map(toAiring),
  holes: dto.holes.map((hole) => ({
    start: hole.start_minute,
    end: hole.end_minute,
    reason: hole.reason,
    blocking: hole.blocking,
  })),
  warnings: dto.warnings.map((warning) => ({
    code: warning.code,
    airingId: warning.airing_id,
    blocking: warning.blocking,
  })),
});

/** Day repository backed by `/api/v1/days` and `/api/v1/channels/{id}/days`. */
export function createHttpDayRepository(client: ApiClient): DayRepository {
  const options = { client, throwOnError: true as const };
  const day = ({ channelId, date }: DayRef) => ({ path: { channel_id: channelId, on: date } });
  const airing = ({ channelId, date }: DayRef, id: string) => ({
    path: { channel_id: channelId, on: date, airing_id: id },
  });
  return {
    getDate: async (date) => {
      const { data } = await daysGetDate({ ...options, path: { on: date } });
      return {
        date: data.date,
        clockOffsetMs: Date.parse(data.now) - Date.now(),
        channels: data.channels.map((item) => ({
          channel: toChannel(item.channel),
          day: item.day === null ? null : toDay(item.day),
        })),
      };
    },
    calendar: async (since, until) => {
      const { data } = await daysCalendar({ ...options, query: { since, until } });
      return data.items.map((item) => ({
        channelId: item.channel_id,
        date: item.date,
        ready: item.status === 'ready',
      }));
    },
    getAiring: async (ref, id) => {
      const { data } = await daysGetAiring({ ...options, ...airing(ref, id) });
      return { ...toAiring(data), tracks: data.tracks.map(toTrack) };
    },
    build: async (ref) => {
      const { data } = await daysBuild({ ...options, ...day(ref) });
      return toDay(data);
    },
    rebuild: async (ref, version, keepManual) => {
      const body = { version, keep_manual: keepManual };
      const { data } = await daysRebuild({ ...options, ...day(ref), body });
      return toDay(data);
    },
    insert: async (ref, version, { episodeId, start, end, replaces }) => {
      const { data } = await daysInsertAiring({
        ...options,
        ...day(ref),
        body: {
          version,
          episode_id: episodeId,
          start_minute: start,
          end_minute: end,
          replaces: [...replaces],
        },
      });
      return toDay(data);
    },
    remove: async (ref, version, id) => {
      const { data } = await daysDeleteAiring({
        ...options,
        ...airing(ref, id),
        query: { version },
      });
      return toDay(data);
    },
    changeSlot: async (ref, version, id, { start, end, startMode }) => {
      const { data } = await daysChangeSlot({
        ...options,
        ...airing(ref, id),
        body: { version, start_minute: start, end_minute: end, start_mode: startMode },
      });
      return toDay(data);
    },
    swap: async (ref, version, id, withId) => {
      const body = { version, with_airing_id: withId };
      const { data } = await daysSwapAirings({ ...options, ...airing(ref, id), body });
      return toDay(data);
    },
    replaceEpisode: async (ref, version, id, episodeId) => {
      const body = { version, episode_id: episodeId };
      const { data } = await daysReplaceEpisode({ ...options, ...airing(ref, id), body });
      return toDay(data);
    },
    replaceTracks: async (ref, version, id, keys) => {
      const body = { version, keys: [...keys] };
      const { data } = await daysReplaceTracks({ ...options, ...airing(ref, id), body });
      return toDay(data);
    },
    refresh: async (ref, version, id) => {
      const { data } = await daysRefreshAiring({
        ...options,
        ...airing(ref, id),
        body: { version },
      });
      return toDay(data);
    },
    send: async () => {
      await daysSend(options);
    },
  };
}
