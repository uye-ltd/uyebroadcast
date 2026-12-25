import { http, HttpResponse } from 'msw';

import type { MeResponse } from '@/shared/api';

const EDITOR: MeResponse = { username: 'editor', roles: ['editor'] };

/** Handlers implementing `openapi/openapi.json` for a signed-in editor. */
export function createHandlers(baseUrl = '') {
  return [http.get(`${baseUrl}/api/v1/me`, () => HttpResponse.json(EDITOR))];
}
