import { http, HttpResponse } from 'msw';

import type { ProgrammeUpdate } from '@/shared/api';

import { page } from './catalogue-handlers';
import { problem } from './problem';
import { canBeReady, nextNumber, programmeOut, uuid } from './schedule-store';
import type { Store, StoredProgramme } from './schedule-store';

const missing = () => problem(404, 'programme_not_found', 'There is no such programme');
const stale = () => problem(409, 'stale_version', 'Someone else changed it; reload and try again');

const slugTaken = (store: Store, slug: string, except: string): boolean =>
  [...store.programmes.values()].some((item) => item.slug === slug && item.id !== except);

/** Saves the fields and returns to draft the episodes that no longer fit. */
function save(store: Store, programme: StoredProgramme): number[] {
  store.programmes.set(programme.id, programme);
  const demoted = [...store.episodes.values()].filter(
    (episode) =>
      episode.programme_id === programme.id &&
      episode.status === 'ready' &&
      !canBeReady(store, episode),
  );
  for (const episode of demoted) {
    store.episodes.set(episode.id, { ...episode, status: 'draft', version: episode.version + 1 });
  }
  return demoted.map((episode) => episode.number);
}

const fieldsOf = (body: ProgrammeUpdate | Omit<ProgrammeUpdate, 'version'>, slug: string) => ({
  title: body.title,
  slug: body.slug ?? slug,
  description: body.description ?? '',
  color: body.color,
  cover_id: body.cover_id ?? null,
  duration_minutes: body.duration_minutes,
  start_mode: body.start_mode ?? 'soft',
});

/** Handlers of programmes. */
export function programmeHandlers(api: string, store: Store) {
  const find = (id: unknown): StoredProgramme | undefined => store.programmes.get(String(id));
  const archive = (action: string, at: string | null) =>
    http.post(`${api}/programmes/:id/${action}`, ({ params }) => {
      const current = find(params['id']);
      if (current === undefined) {
        return missing();
      }
      const next = { ...current, archived_at: at, version: current.version + 1 };
      store.programmes.set(next.id, next);
      return HttpResponse.json(programmeOut(store, next));
    });
  return [
    http.get(`${api}/programmes`, ({ request }) => {
      const url = new URL(request.url);
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const archived = url.searchParams.get('archived');
      const items = [...store.programmes.values()]
        .filter((item) => item.title.toLowerCase().includes(q))
        .filter((item) => archived === null || String(item.archived_at !== null) === archived)
        .toSorted((a, b) => a.title.localeCompare(b.title))
        .map((item) => programmeOut(store, item));
      return HttpResponse.json(page(items, url));
    }),
    http.post(`${api}/programmes`, async ({ request }) => {
      const body = (await request.json()) as ProgrammeUpdate;
      const id = uuid();
      const slug = body.slug ?? `programme-${id.slice(0, 8)}`;
      if (slugTaken(store, slug, id)) {
        return problem(409, 'slug_taken', 'Another programme has this slug');
      }
      const next = { id, version: 1, archived_at: null, ...fieldsOf(body, slug) };
      store.programmes.set(id, next);
      return HttpResponse.json(programmeOut(store, next), { status: 201 });
    }),
    http.get(`${api}/programmes/:id`, ({ params }) => {
      const current = find(params['id']);
      return current === undefined ? missing() : HttpResponse.json(programmeOut(store, current));
    }),
    http.put(`${api}/programmes/:id`, async ({ params, request }) => {
      const body = (await request.json()) as ProgrammeUpdate;
      const current = find(params['id']);
      if (current === undefined) {
        return missing();
      }
      if (current.version !== body.version) {
        return stale();
      }
      if (slugTaken(store, body.slug ?? current.slug, current.id)) {
        return problem(409, 'slug_taken', 'Another programme has this slug');
      }
      const next = { ...current, ...fieldsOf(body, current.slug), version: current.version + 1 };
      const demoted = save(store, next);
      return HttpResponse.json({ ...programmeOut(store, next), demoted_episodes: demoted });
    }),
    http.delete(`${api}/programmes/:id`, ({ params, request }) => {
      const current = find(params['id']);
      if (current === undefined) {
        return missing();
      }
      if (String(current.version) !== new URL(request.url).searchParams.get('version')) {
        return stale();
      }
      if (nextNumber(store, current.id) > 1) {
        return problem(409, 'programme_has_episodes', 'The programme has episodes');
      }
      store.programmes.delete(current.id);
      return new HttpResponse(null, { status: 204 });
    }),
    archive('archive', '2026-12-25T00:00:00Z'),
    archive('unarchive', null),
  ];
}
