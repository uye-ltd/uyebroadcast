import { http, HttpResponse } from 'msw';

import type { Me } from '@/shared/api';

import { airedHandlers } from './aired-handlers';
import { catalogueHandlers } from './catalogue-handlers';
import { channelHandlers } from './channel-handlers';
import { seedPlans } from './day-data';
import { dayHandlers } from './day-handlers';
import { episodeHandlers } from './episode-handlers';
import { problem } from './problem';
import { programmeHandlers } from './programme-handlers';
import { rulesHandlers } from './rules-handlers';
import { seed, uuid } from './schedule-store';

const EDITOR: Me = { username: 'editor', roles: ['editor'] };

/** Handlers implementing `openapi/openapi.json` for an editor who is signed in until `/auth/logout`. */
export function createHandlers(baseUrl = '') {
  let signedIn = true;
  const api = `${baseUrl}/api/v1`;
  const store = seed();
  seedPlans(store);
  return [
    // Without a session every endpoint refuses; with one, the handlers below answer.
    http.all(`${api}/*`, () => (signedIn ? undefined : problem(401, 'unauthorized', 'Signed out'))),
    http.get(`${api}/me`, () => HttpResponse.json(EDITOR)),
    http.post(`${baseUrl}/auth/logout`, () => {
      signedIn = false;
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${api}/covers`, async ({ request }) => {
      const file = (await request.formData()).get('file') as Blob;
      const id = uuid();
      store.covers.set(id, file);
      return HttpResponse.json({ id, width: 320, height: 320 }, { status: 201 });
    }),
    http.get(`${api}/covers/:id/thumbnail`, async ({ params }) => {
      const file = store.covers.get(String(params['id']));
      return file === undefined
        ? problem(404, 'cover_not_found', 'There is no such cover')
        : HttpResponse.arrayBuffer(await file.arrayBuffer(), {
            headers: { 'Content-Type': file.type },
          });
    }),
    ...catalogueHandlers(api),
    ...programmeHandlers(api, store),
    ...episodeHandlers(api, store),
    ...channelHandlers(api, store),
    ...rulesHandlers(api, store),
    ...dayHandlers(api, store),
    ...airedHandlers(api, store),
  ];
}
