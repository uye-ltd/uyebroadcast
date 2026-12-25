import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { createHttpSessionRepository } from '@/entities/session/api/http-session-repository';
import { createApiClient } from '@/shared/api';
import { createHandlers } from '@/shared/mocks';
import { server } from '@tests/support';

// The page origin: happy-dom applies CORS to mocked responses.
const BASE_URL = window.location.origin;
const repository = createHttpSessionRepository(createApiClient({ baseUrl: BASE_URL }));

function answer(status: number): void {
  server.use(
    http.get(`${BASE_URL}/api/v1/me`, () =>
      HttpResponse.json({ title: 'Refused', status }, { status }),
    ),
  );
}

describe('createHttpSessionRepository', () => {
  it('returns the signed-in editor', async () => {
    server.use(...createHandlers(BASE_URL));

    await expect(repository.me()).resolves.toEqual({
      status: 'editor',
      username: 'editor',
      roles: ['editor'],
    });
  });

  it.each([
    [401, 'anonymous'],
    [403, 'forbidden'],
  ])('reads %i as %s', async (status, expected) => {
    answer(status);

    await expect(repository.me()).resolves.toEqual({ status: expected });
  });

  it('signs out at the gateway', async () => {
    server.use(...createHandlers(BASE_URL));

    await repository.signOut();

    await expect(repository.me()).resolves.toEqual({ status: 'anonymous' });
  });

  it('throws other failures', async () => {
    answer(500);

    await expect(repository.me()).rejects.toMatchObject({ status: 500 });
  });
});
