import { http, HttpResponse } from 'msw';

import type { CopyWeekdayIn, DayIn, DayRulesOut, WindowIo } from '@/shared/api';

import { problem } from './problem';
import type { Store, StoredDay } from './schedule-store';

const DAY_MINUTES = 1440;

const stale = () => problem(409, 'stale_version', 'Someone else changed it; reload and try again');
const noDate = () =>
  problem(404, 'special_date_not_found', 'The channel has no special rules for this date');

const weekdayOf = (date: string): number => (new Date(date).getUTCDay() + 6) % 7;

function gapsOf(windows: readonly WindowIo[]) {
  const gaps = [];
  let covered = 0;
  for (const window of windows.toSorted((a, b) => a.start_minute - b.start_minute)) {
    if (window.start_minute > covered) {
      gaps.push({ start_minute: covered, end_minute: window.start_minute });
    }
    covered = Math.max(covered, window.end_minute);
  }
  if (covered < DAY_MINUTES) {
    gaps.push({ start_minute: covered, end_minute: DAY_MINUTES });
  }
  return gaps;
}

function warningsOf(store: Store, windows: readonly WindowIo[]): DayRulesOut['warnings'] {
  return windows.flatMap((window) =>
    window.options.flatMap(({ programme_id }) => {
      const at = { programme_id, start_minute: window.start_minute };
      const ready = [...store.episodes.values()].some(
        (episode) => episode.programme_id === programme_id && episode.status === 'ready',
      );
      return [
        ...(store.programmes.get(programme_id)?.archived_at
          ? [{ code: 'programme_archived' as const, ...at }]
          : []),
        ...(ready ? [] : [{ code: 'no_ready_episodes' as const, ...at }]),
      ];
    }),
  );
}

/** The rules of a weekday (a number) or of a date; a weekday that was never saved has version 0. */
function view(store: Store, channel: string, day: string): DayRulesOut {
  const stored = store.days.get(`${channel}:${day}`) ?? { version: 0, windows: [] };
  const weekly = day.length === 1;
  return {
    weekday: weekly ? Number(day) : null,
    date: weekly ? null : day,
    version: stored.version,
    windows: [...stored.windows],
    gaps: gapsOf(stored.windows),
    warnings: warningsOf(store, stored.windows),
  };
}

/** Why the server would refuse the windows, if it would. */
function refusal(store: Store, windows: readonly WindowIo[]) {
  const ordered = windows.toSorted((a, b) => a.start_minute - b.start_minute);
  if (ordered.some((w, i) => i > 0 && (ordered[i - 1]?.end_minute ?? 0) > w.start_minute)) {
    return problem(422, 'windows_overlap', 'Windows of one day must not overlap');
  }
  for (const window of windows) {
    if (window.options.reduce((sum, option) => sum + option.weight, 0) !== 100) {
      return problem(422, 'weights_not_100', 'The weights of every window must add up to 100');
    }
    const length = window.end_minute - window.start_minute;
    const fits = window.options.every(
      (option) => store.programmes.get(option.programme_id)?.duration_minutes === length,
    );
    if (!fits) {
      return problem(
        422,
        'window_length_mismatch',
        'A window is as long as each of its programmes',
      );
    }
  }
  return undefined;
}

/** Saves a day at its version, or says why not. */
function save(store: Store, channel: string, day: string, body: DayIn) {
  if ((store.days.get(`${channel}:${day}`)?.version ?? 0) !== body.version) {
    return stale();
  }
  const refused = refusal(store, body.windows);
  if (refused !== undefined) {
    return refused;
  }
  const next: StoredDay = { version: body.version + 1, windows: body.windows };
  store.days.set(`${channel}:${day}`, next);
  return HttpResponse.json(view(store, channel, day));
}

/** Handlers of the rules of channels. */
export function rulesHandlers(api: string, store: Store) {
  const base = `${api}/channels/:id`;
  return [
    http.get(`${base}/rules`, ({ params, request }) => {
      const id = String(params['id']);
      const since = new URL(request.url).searchParams.get('since') ?? '';
      const dates = [...store.days.keys()]
        .filter((key) => key.startsWith(`${id}:`))
        .map((key) => key.slice(id.length + 1))
        .filter((day) => day.length > 1 && day >= since)
        .toSorted((a, b) => a.localeCompare(b));
      return HttpResponse.json({
        weekdays: [0, 1, 2, 3, 4, 5, 6].map((day) => view(store, id, String(day))),
        dates: dates.map((day) => view(store, id, day)),
      });
    }),
    http.put(`${base}/weekdays/:day`, async ({ params, request }) =>
      save(store, String(params['id']), String(params['day']), (await request.json()) as DayIn),
    ),
    http.post(`${base}/weekdays/:day/copy`, async ({ params, request }) => {
      const id = String(params['id']);
      const body = (await request.json()) as CopyWeekdayIn;
      const source = view(store, id, String(params['day']));
      const outdated =
        source.version !== body.version ||
        body.targets.some(
          ({ weekday, version }) => view(store, id, String(weekday)).version !== version,
        );
      if (outdated) {
        return stale();
      }
      for (const { weekday, version } of body.targets) {
        store.days.set(`${id}:${String(weekday)}`, {
          version: version + 1,
          windows: source.windows,
        });
      }
      return HttpResponse.json({
        weekdays: [0, 1, 2, 3, 4, 5, 6].map((day) => view(store, id, String(day))),
        dates: [],
      });
    }),
    http.put(`${base}/dates/:on`, async ({ params, request }) => {
      const id = String(params['id']);
      const on = String(params['on']);
      return store.days.has(`${id}:${on}`)
        ? save(store, id, on, (await request.json()) as DayIn)
        : noDate();
    }),
    http.post(`${base}/dates/:on`, ({ params }) => {
      const id = String(params['id']);
      const on = String(params['on']);
      if (store.days.has(`${id}:${on}`)) {
        return problem(
          409,
          'special_date_exists',
          'The channel already has special rules for this date',
        );
      }
      const template = store.days.get(`${id}:${String(weekdayOf(on))}`);
      store.days.set(`${id}:${on}`, { version: 1, windows: template?.windows ?? [] });
      return HttpResponse.json(view(store, id, on), { status: 201 });
    }),
    http.delete(`${base}/dates/:on`, ({ params, request }) => {
      const key = `${String(params['id'])}:${String(params['on'])}`;
      const stored = store.days.get(key);
      if (stored === undefined) {
        return noDate();
      }
      if (String(stored.version) !== new URL(request.url).searchParams.get('version')) {
        return stale();
      }
      store.days.delete(key);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}
