import { http, HttpResponse } from 'msw';

import type {
  AiringEpisodeIn,
  AiringIn,
  DayVersionIn,
  RebuildIn,
  SlotIn,
  SwapIn,
  TracklistIn,
} from '@/shared/api';

import { TRACK_LIST } from './catalogue-data';
import { airingOut, copyOf, dateIn, dayOut, draw, editableFrom, savePlan } from './day-engine';
import type { StoredAiring, StoredPlan } from './day-engine';
import { problem } from './problem';
import type { Store, StoredEpisode } from './schedule-store';

const MAX_DAYS_AHEAD = 14;

const noDay = () => problem(404, 'day_not_found', 'The channel has no day for this date');
const noAiring = () => problem(404, 'airing_not_found', 'The day has no such airing');
const stale = () => problem(409, 'stale_version', 'Someone else changed it; reload and try again');
const locked = () =>
  problem(409, 'airing_locked', 'What starts within a minute or has started cannot be changed');
const overlap = () => problem(409, 'airings_overlap', 'Other airings take this time');

type Refusal = ReturnType<typeof problem>;
/** The airings after a change, or why it is refused. */
type Change = (plan: StoredPlan, first: number) => readonly StoredAiring[] | Refusal;

const refused = (result: readonly StoredAiring[] | Refusal): result is Refusal =>
  !Array.isArray(result);

const at = (airing: StoredAiring, start: number): StoredAiring => ({
  ...airing,
  start,
  end: start + airing.end - airing.start,
});

const crosses = (a: StoredAiring, b: { start: number; end: number }): boolean =>
  a.start < b.end && b.start < a.end;

/** Exchanges two airings; those between them shift. */
function swapped(plan: StoredPlan, a: StoredAiring, b: StoredAiring): readonly StoredAiring[] {
  const [early, late] = a.start < b.start ? [a, b] : [b, a];
  const shift = late.end - late.start - (early.end - early.start);
  return plan.airings.map((airing) => {
    if (airing === early) {
      return { ...at(early, late.end - (early.end - early.start)), manual: true };
    }
    if (airing === late) {
      return { ...at(late, early.start), manual: true };
    }
    const between = airing.start > early.start && airing.start < late.start;
    return between && shift !== 0 ? { ...at(airing, airing.start + shift), manual: true } : airing;
  });
}

/** Handlers of days. */
export function dayHandlers(api: string, store: Store) {
  const base = `${api}/channels/:id/days/:on`;
  type Params = Readonly<Record<string, string | readonly string[] | undefined>>;
  const planOf = (params: Params): StoredPlan | undefined =>
    store.plans.get(`${String(params['id'])}:${String(params['on'])}`);

  /** Applies a change at a version of the day. */
  const edit = (params: Params, version: number, change: Change, status = 200) => {
    const plan = planOf(params);
    if (plan === undefined) {
      return noDay();
    }
    if (plan.date < dateIn(0)) {
      return problem(409, 'day_read_only', 'A day that is over cannot be changed');
    }
    if (plan.version !== version) {
      return stale();
    }
    const airings = change(plan, editableFrom(plan.date));
    if (refused(airings)) {
      return airings;
    }
    const next = savePlan(store, { ...plan, version: version + 1, airings, author: 'editor' });
    return HttpResponse.json(dayOut(store, next), { status });
  };

  /** Applies a change to one airing that is not locked. */
  const editAiring = (
    params: Params,
    version: number,
    change: (airing: StoredAiring, plan: StoredPlan) => readonly StoredAiring[] | Refusal,
  ) =>
    edit(params, version, (plan, first) => {
      const airing = plan.airings.find(({ id }) => id === params['airing']);
      if (airing === undefined) {
        return noAiring();
      }
      return airing.start < first ? locked() : change(airing, plan);
    });

  const put = (plan: StoredPlan, airing: StoredAiring): readonly StoredAiring[] =>
    plan.airings.map((other) => (other.id === airing.id ? airing : other));

  /** A ready episode of an active programme, or why it cannot air. */
  const source = (id: string): StoredEpisode | Refusal => {
    const episode = store.episodes.get(id);
    if (episode === undefined) {
      return problem(404, 'episode_not_found', 'There is no such episode');
    }
    if (episode.status !== 'ready') {
      return problem(409, 'episode_is_draft', 'Only a ready episode can go on air');
    }
    return store.programmes.get(episode.programme_id)?.archived_at
      ? problem(409, 'programme_archived', 'The programme is archived')
      : episode;
  };

  return [
    http.get(`${api}/days`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const [since, until] = [query.get('since') ?? '', query.get('until') ?? ''];
      return HttpResponse.json({
        items: [...store.plans.values()]
          .filter(({ date }) => date >= since && date <= until)
          .toSorted((a, b) => a.date.localeCompare(b.date) || a.channelId - b.channelId)
          .map((plan) => ({
            channel_id: plan.channelId,
            date: plan.date,
            status: plan.ready ? ('ready' as const) : ('incomplete' as const),
            version: plan.version,
            sent_version: plan.sentVersion,
          })),
      });
    }),
    http.post(`${api}/days/send`, () => {
      const plans = [...store.plans.values()].filter(({ date }) => date >= dateIn(0));
      const sent = plans.map((plan) => savePlan(store, plan)).filter(({ ready }) => ready);
      return HttpResponse.json({ messages: sent.length + 1 });
    }),
    http.get(`${api}/days/:on`, ({ params }) => {
      const on = String(params['on']);
      const channels = [...store.channels.values()].toSorted((a, b) => a.sort_order - b.sort_order);
      return HttpResponse.json({
        date: on,
        now: new Date().toISOString(),
        channels: channels.flatMap((channel) => {
          const plan = store.plans.get(`${String(channel.id)}:${on}`);
          return channel.archived_at !== null && plan === undefined
            ? []
            : [{ channel, day: plan === undefined ? null : dayOut(store, plan) }];
        }),
      });
    }),
    http.post(base, ({ params }) => {
      const on = String(params['on']);
      const channelId = Number(params['id']);
      if (planOf(params) !== undefined) {
        return problem(409, 'day_exists', 'The day is already built; rebuild it instead');
      }
      if (on < dateIn(0) || on > dateIn(MAX_DAYS_AHEAD)) {
        return problem(422, 'day_out_of_range', 'Days are built from today up to 14 days ahead');
      }
      const drawn = draw(store, channelId, on, []);
      const plan = savePlan(store, {
        ...drawn,
        channelId,
        date: on,
        version: 1,
        author: 'editor',
      });
      return HttpResponse.json(dayOut(store, plan), { status: 201 });
    }),
    http.post(`${base}/rebuild`, async ({ params, request }) => {
      const body = (await request.json()) as RebuildIn;
      const plan = planOf(params);
      if (plan === undefined) {
        return noDay();
      }
      if (plan.version !== body.version) {
        return stale();
      }
      const first = editableFrom(plan.date);
      const kept = plan.airings.filter(
        ({ start, manual }) => start < first || (body.keep_manual !== false && manual),
      );
      const next = savePlan(store, {
        ...plan,
        ...draw(store, plan.channelId, plan.date, kept),
        version: plan.version + 1,
        author: 'editor',
      });
      return HttpResponse.json(dayOut(store, next));
    }),
    http.post(`${base}/airings`, async ({ params, request }) => {
      const body = (await request.json()) as AiringIn;
      return edit(
        params,
        body.version,
        (plan, first) => {
          const episode = source(body.episode_id);
          if (!('tracks' in episode)) {
            return episode;
          }
          const length = store.programmes.get(episode.programme_id)?.duration_minutes ?? 0;
          const start = body.start_minute;
          const span = { start, end: body.end_minute ?? start + length };
          const inTheWay = plan.airings.filter((airing) => crosses(airing, span));
          if (start < first || inTheWay.some((airing) => airing.start < first)) {
            return locked();
          }
          if (inTheWay.some(({ id }) => !(body.replaces ?? []).includes(id))) {
            return overlap();
          }
          return [
            ...plan.airings.filter((airing) => !inTheWay.includes(airing)),
            copyOf(store, episode, span, true),
          ];
        },
        201,
      );
    }),
    http.get(`${base}/airings/:airing`, ({ params }) => {
      const plan = planOf(params);
      const airing = plan?.airings.find(({ id }) => id === params['airing']);
      return plan === undefined || airing === undefined
        ? noAiring()
        : HttpResponse.json({
            ...airingOut(store, plan, airing),
            day_version: plan.version,
            tracks: airing.tracks.map((track, index) => ({ ...track, position: index + 1 })),
            repeats: [],
            without_duration_positions: [],
          });
    }),
    http.put(`${base}/airings/:airing`, async ({ params, request }) => {
      const body = (await request.json()) as SlotIn;
      return editAiring(params, body.version, (airing, plan) => {
        const span = { start: body.start_minute, end: body.end_minute };
        if (span.start < editableFrom(plan.date)) {
          return locked();
        }
        return plan.airings.some((other) => other !== airing && crosses(other, span))
          ? overlap()
          : put(plan, { ...airing, ...span, startMode: body.start_mode, manual: true });
      });
    }),
    http.delete(`${base}/airings/:airing`, ({ params, request }) =>
      editAiring(params, Number(new URL(request.url).searchParams.get('version')), (airing, plan) =>
        plan.airings.filter((other) => other !== airing),
      ),
    ),
    http.post(`${base}/airings/:airing/swap`, async ({ params, request }) => {
      const body = (await request.json()) as SwapIn;
      return editAiring(params, body.version, (airing, plan) => {
        const other = plan.airings.find(({ id }) => id === body.with_airing_id);
        if (other === undefined) {
          return noAiring();
        }
        return other.start < editableFrom(plan.date) ? locked() : swapped(plan, airing, other);
      });
    }),
    http.put(`${base}/airings/:airing/episode`, async ({ params, request }) => {
      const body = (await request.json()) as AiringEpisodeIn;
      return editAiring(params, body.version, (airing, plan) => {
        const episode = source(body.episode_id);
        return 'tracks' in episode
          ? put(plan, {
              ...copyOf(store, episode, { start: airing.start, end: airing.end }, true),
              id: airing.id,
            })
          : episode;
      });
    }),
    http.put(`${base}/airings/:airing/tracks`, async ({ params, request }) => {
      const body = (await request.json()) as TracklistIn;
      return editAiring(params, body.version, (airing, plan) => {
        const tracks = body.keys.flatMap((key) => TRACK_LIST.filter((track) => track.key === key));
        return tracks.length < body.keys.length
          ? problem(422, 'unknown_tracks', 'The catalogue has no track with some of the keys')
          : put(plan, { ...airing, tracks, manual: true });
      });
    }),
    http.post(`${base}/airings/:airing/refresh`, async ({ params, request }) => {
      const body = (await request.json()) as DayVersionIn;
      return editAiring(params, body.version, (airing, plan) => {
        const episode = source(airing.episode.id);
        return 'tracks' in episode
          ? put(plan, {
              ...copyOf(store, episode, { start: airing.start, end: airing.end }, airing.manual),
              id: airing.id,
            })
          : episode;
      });
    }),
  ];
}
