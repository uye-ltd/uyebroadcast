import {
  channelsCopyWeekday,
  channelsCreateDate,
  channelsDeleteDate,
  channelsReplaceDate,
  channelsReplaceWeekday,
  channelsRules,
} from '@/shared/api';
import type { ApiClient, DayIn, DayRulesOut } from '@/shared/api';

import type { RulesRepository } from '../model/repository';
import type { DayRules, RuleWindow } from '../model/rule';

const toDay = (dto: DayRulesOut): DayRules => ({
  day: dto.date ?? dto.weekday ?? 0,
  version: dto.version,
  windows: dto.windows.map((window) => ({
    start: window.start_minute,
    end: window.end_minute,
    options: window.options.map((option) => ({
      programmeId: option.programme_id,
      weight: option.weight,
      pick: option.pick,
      restDays: option.rest_days ?? 0,
    })),
  })),
  gaps: dto.gaps.map((gap) => ({ start: gap.start_minute, end: gap.end_minute })),
  warnings: dto.warnings.map((warning) => ({
    code: warning.code,
    programmeId: warning.programme_id,
    start: warning.start_minute,
  })),
});

const toBody = (version: number, windows: readonly RuleWindow[]): DayIn => ({
  version,
  windows: windows.map((window) => ({
    start_minute: window.start,
    end_minute: window.end,
    options: window.options.map((option) => ({
      programme_id: option.programmeId,
      weight: option.weight,
      pick: option.pick,
      rest_days: option.restDays,
    })),
  })),
});

/** Rules repository backed by `/api/v1/channels/{id}`. */
export function createHttpRulesRepository(client: ApiClient): RulesRepository {
  const options = { client, throwOnError: true as const };
  return {
    get: async (id, since) => {
      const { data } = await channelsRules({
        ...options,
        path: { channel_id: id },
        query: { since },
      });
      return { weekdays: data.weekdays.map(toDay), dates: data.dates.map(toDay) };
    },
    saveDay: async (id, day, version, windows) => {
      const body = toBody(version, windows);
      const { data } =
        typeof day === 'number'
          ? await channelsReplaceWeekday({
              ...options,
              path: { channel_id: id, weekday: day },
              body,
            })
          : await channelsReplaceDate({ ...options, path: { channel_id: id, on: day }, body });
      return toDay(data);
    },
    copyDay: async (id, from, to) => {
      await channelsCopyWeekday({
        ...options,
        path: { channel_id: id, weekday: from.day },
        body: {
          version: from.version,
          targets: to.map(({ day, version }) => ({ weekday: day, version })),
        },
      });
    },
    createDate: async (id, date) => {
      const { data } = await channelsCreateDate({
        ...options,
        path: { channel_id: id, on: date },
        body: { copy_template: true },
      });
      return toDay(data);
    },
    deleteDate: async (id, date, version) => {
      await channelsDeleteDate({
        ...options,
        path: { channel_id: id, on: date },
        query: { version },
      });
    },
  };
}
