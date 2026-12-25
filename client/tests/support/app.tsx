import { createMemoryHistory } from '@tanstack/react-router';
import { configure, render } from '@testing-library/react';

import { App } from '@/app/app';
import { createDependencies } from '@/app/composition/dependencies';
import type { AppDependencies } from '@/app/composition/dependencies';
import { createNoopLogger } from '@/shared/lib/logger';
import { createHandlers } from '@/shared/mocks';

import { server } from './msw';

// The page origin of the test environment, so that no request is cross-origin.
// Long tracklists take a while to query in the test DOM.
configure({ asyncUtilTimeout: 5000 });

export const TEST_API = 'http://localhost:3000';

/** The ports of the application over a mock server of their own. */
export function mockDependencies(): AppDependencies {
  server.use(...createHandlers(TEST_API));
  const real = createDependencies(
    { apiBaseUrl: TEST_API, enableMocks: false, logLevel: 'error', logFormat: 'json' },
    createNoopLogger(),
  );
  real.queryClient.setDefaultOptions({ queries: { retry: false } });
  return real;
}

/** The application over the mock server, at `path`; the dependencies can stand in for another editor. */
export function renderApp(path: string, overrides: Partial<AppDependencies> = {}): AppDependencies {
  const dependencies = { ...mockDependencies(), ...overrides };
  render(
    <App dependencies={dependencies} history={createMemoryHistory({ initialEntries: [path] })} />,
  );
  return dependencies;
}

export const WALK = '00000000-0000-4000-8000-000000000001';
export const MORNING = '00000000-0000-4000-8000-000000000002';
export const MORNING_EPISODE = `/programmes/${MORNING}/episodes/00000000-0000-4000-8000-000000000012`;
export const WALK_EPISODE = `/programmes/${WALK}/episodes/00000000-0000-4000-8000-000000000011`;
