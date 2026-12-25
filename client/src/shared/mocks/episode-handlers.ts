import { http, HttpResponse } from 'msw';

import type { EpisodeUpdate, TracklistIn } from '@/shared/api';

import { TRACK_LIST } from './catalogue-data';
import { page } from './catalogue-handlers';
import { problem } from './problem';
import { canBeReady, episodeOut, nextNumber, summaryOut, uuid } from './schedule-store';
import type { Store, StoredEpisode } from './schedule-store';

const missing = () => problem(404, 'episode_not_found', 'There is no such episode');
const stale = () => problem(409, 'stale_version', 'Someone else changed it; reload and try again');

const numberTaken = (store: Store, episode: StoredEpisode, number: number): boolean =>
  [...store.episodes.values()].some(
    (other) =>
      other.id !== episode.id &&
      other.programme_id === episode.programme_id &&
      other.number === number,
  );

/** The fields of an update, or why it is refused. */
function update(store: Store, current: StoredEpisode, body: EpisodeUpdate) {
  if (numberTaken(store, current, body.number)) {
    return problem(409, 'episode_number_taken', 'The programme already has this number');
  }
  if (body.status === 'ready' && !canBeReady(store, current)) {
    return problem(409, 'episode_not_ready', 'The tracks cannot go on air');
  }
  const next: StoredEpisode = {
    ...current,
    number: body.number,
    title: body.title ?? null,
    description: body.description ?? '',
    cover_id: body.cover_id ?? null,
    status: body.status,
    version: current.version + 1,
  };
  store.episodes.set(next.id, next);
  return HttpResponse.json(episodeOut(store, next));
}

/** Replaces the tracklist; a ready episode that no longer fits returns to draft. */
function replaceTracks(store: Store, current: StoredEpisode, keys: readonly string[]) {
  const tracks = keys.map((key) => TRACK_LIST.find((track) => track.key === key));
  if (tracks.includes(undefined)) {
    return problem(422, 'unknown_tracks', 'The catalogue has no track with some of the keys');
  }
  let next: StoredEpisode = {
    ...current,
    tracks: tracks.filter((track) => track !== undefined),
    version: current.version + 1,
  };
  const demoted = next.status === 'ready' && !canBeReady(store, next);
  if (demoted) {
    next = { ...next, status: 'draft' };
  }
  store.episodes.set(next.id, next);
  return HttpResponse.json({ ...episodeOut(store, next), demoted, incomplete_release: false });
}

/** Handlers of episodes. */
export function episodeHandlers(api: string, store: Store) {
  const find = (id: unknown): StoredEpisode | undefined => store.episodes.get(String(id));
  return [
    http.get(`${api}/episodes`, ({ request }) => {
      const url = new URL(request.url);
      const programme = url.searchParams.get('programme_id');
      const status = url.searchParams.get('status');
      const items = [...store.episodes.values()]
        .filter((episode) => programme === null || episode.programme_id === programme)
        .filter((episode) => status === null || episode.status === status)
        .toSorted((a, b) => b.number - a.number)
        .map((episode) => summaryOut(store, episode));
      return HttpResponse.json(page(items, url));
    }),
    http.post(`${api}/episodes`, async ({ request }) => {
      const body = (await request.json()) as { programme_id: string };
      const episode: StoredEpisode = {
        id: uuid(),
        programme_id: body.programme_id,
        number: nextNumber(store, body.programme_id),
        title: null,
        description: '',
        cover_id: null,
        status: 'draft',
        version: 1,
        created_at: '2026-12-25T12:00:00Z',
        tracks: [],
      };
      store.episodes.set(episode.id, episode);
      return HttpResponse.json(episodeOut(store, episode), { status: 201 });
    }),
    http.get(`${api}/episodes/:id`, ({ params }) => {
      const current = find(params['id']);
      return current === undefined ? missing() : HttpResponse.json(episodeOut(store, current));
    }),
    http.put(`${api}/episodes/:id`, async ({ params, request }) => {
      const body = (await request.json()) as EpisodeUpdate;
      const current = find(params['id']);
      if (current === undefined) {
        return missing();
      }
      return current.version === body.version ? update(store, current, body) : stale();
    }),
    http.put(`${api}/episodes/:id/tracks`, async ({ params, request }) => {
      const body = (await request.json()) as TracklistIn;
      const current = find(params['id']);
      if (current === undefined) {
        return missing();
      }
      return current.version === body.version ? replaceTracks(store, current, body.keys) : stale();
    }),
    http.get(`${api}/episodes/:id/usage`, ({ params }) => {
      const current = find(params['id']);
      if (current === undefined) {
        return missing();
      }
      const others = [...store.episodes.values()].filter((episode) => episode.id !== current.id);
      const items = [...new Set(current.tracks.map((track) => track.key))].flatMap((key) => {
        const episodes = others
          .filter((episode) => episode.tracks.some((track) => track.key === key))
          .map((episode) => summaryOut(store, episode));
        return episodes.length === 0 ? [] : [{ key, episodes }];
      });
      return HttpResponse.json({ items });
    }),
  ];
}
