import { http, HttpResponse } from 'msw';

import type { AiredOut } from '@/shared/api';

import { TRACK_LIST } from './catalogue-data';
import { airingOut, dateIn } from './day-engine';
import type { StoredPlan } from './day-engine';
import type { Store } from './schedule-store';

/** The radio reports this many days back. */
const DAYS = 2;
const ROTATION_MS = 4 * 60_000;

interface Track {
  readonly key: string;
  readonly title: string;
  readonly artists: readonly string[];
  readonly duration_ms: number | null;
}

/** Plays of a built day up to now: its airings, and the rotation of the radio where it has none. */
function playsOf(store: Store, plan: StoredPlan, now: number): AiredOut[] {
  const midnight = Date.parse(`${plan.date}T00:00:00Z`);
  const found: AiredOut[] = [];
  const airings = plan.airings.toSorted((a, b) => a.start - b.start);
  const play = (
    at: number,
    track: Track,
    source: Pick<AiredOut, 'airing_id' | 'programme' | 'episode'>,
  ) => {
    // The same play has the same id on every read, and ids grow with the time.
    const id = `${plan.date.replaceAll('-', '')}-0000-4000-8000-${String(plan.channelId)}${String((at - midnight) / 1000).padStart(11, '0')}`;
    found.push({
      id,
      channel_id: plan.channelId,
      started_at: new Date(at).toISOString(),
      received_at: new Date(at + 2000).toISOString(),
      track_key: track.key,
      title: track.title,
      artist: track.artists.join(', '),
      ...source,
    });
  };
  const rotate = (from: number, to: number) => {
    for (let at = from; at < Math.min(to, now); at += ROTATION_MS) {
      const track = TRACK_LIST[Math.floor(at / ROTATION_MS) % TRACK_LIST.length];
      if (track !== undefined) {
        play(at, track, { airing_id: null, programme: null, episode: null });
      }
    }
  };
  let free = midnight;
  for (const airing of airings) {
    const start = midnight + airing.start * 60_000;
    const end = midnight + airing.end * 60_000;
    rotate(free, start);
    free = end;
    const out = airingOut(store, plan, airing);
    let at = start;
    for (const track of airing.tracks) {
      if (at >= Math.min(end, now)) {
        break;
      }
      play(at, track, {
        airing_id: airing.id,
        programme: { title: out.programme_title, slug: out.programme_slug },
        episode: { number: out.episode_number, title: out.episode_title },
      });
      at += Math.round((track.duration_ms ?? ROTATION_MS) / 1000) * 1000;
    }
  }
  rotate(free, midnight + 24 * 60 * 60_000);
  return found;
}

/** Handlers of the log of what went on air. */
export function airedHandlers(api: string, store: Store) {
  return [
    http.get(`${api}/aired`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const channel = query.get('channel_id');
      const since = query.get('since') ?? '';
      const until = query.get('until') ?? '9999';
      const key = query.get('track_key');
      const limit = Number(query.get('limit') ?? 50);
      const from = Number(query.get('cursor') ?? 0);
      const oldest = dateIn(-DAYS + 1);
      const plays = [...store.plans.values()]
        .filter(
          ({ channelId, date }) =>
            date >= oldest &&
            date >= since &&
            date <= until &&
            (channel === null || channelId === Number(channel)),
        )
        .flatMap((plan) => playsOf(store, plan, Date.now()))
        .filter((item) => key === null || item.track_key === key)
        .toSorted(
          (a, b) => b.started_at.localeCompare(a.started_at) || a.channel_id - b.channel_id,
        );
      return HttpResponse.json({
        items: plays.slice(from, from + limit),
        next_cursor: from + limit < plays.length ? String(from + limit) : null,
      });
    }),
  ];
}
