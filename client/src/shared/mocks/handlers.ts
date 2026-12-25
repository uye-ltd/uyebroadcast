import { http, HttpResponse } from 'msw';

import type { Me } from '@/shared/api';

const EDITOR: Me = { username: 'editor', roles: ['editor'] };

/** Handlers implementing `openapi/openapi.json` for an editor who is signed in until `/auth/logout`. */
export function createHandlers(baseUrl = '') {
  let signedIn = true;
  return [
    http.get(`${baseUrl}/api/v1/me`, () =>
      signedIn ? HttpResponse.json(EDITOR) : new HttpResponse(null, { status: 401 }),
    ),
    http.post(`${baseUrl}/auth/logout`, () => {
      signedIn = false;
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}
