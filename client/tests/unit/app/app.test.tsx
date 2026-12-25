import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { AppDependencies } from '@/app/composition/dependencies';
import type { Session, SessionRepository } from '@/entities/session';
import { APP_NAME } from '@/shared/config';
import { createNoopLogger } from '@/shared/lib/logger';
import type { Logger } from '@/shared/lib/logger';
import { dateOf, formatDate } from '@/shared/lib/time';
import { createTestQueryClient } from '@tests/support';
import { renderApp } from '@tests/support/app';

// The heading of the main screen is the date it shows.
const TODAY = formatDate(dateOf(Date.now()));

const EDITOR: Session = { status: 'editor', username: 'editor', roles: ['editor'] };

function sessionOf(session: Session): SessionRepository {
  return { me: () => Promise.resolve(session), signOut: () => Promise.resolve() };
}

function renderAs(path: string, overrides: Partial<AppDependencies> = {}): void {
  renderApp(path, {
    logger: createNoopLogger(),
    queryClient: createTestQueryClient(),
    sessionRepository: sessionOf(EDITOR),
    ...overrides,
  });
}

describe('App', () => {
  it('shows the schedule to an editor', async () => {
    renderAs('/');

    expect(await screen.findByRole('heading', { level: 1, name: TODAY })).toBeVisible();
    await waitFor(() => {
      expect(document.title).toBe(`Schedule · ${APP_NAME}`);
    });
  });

  it.each([
    ['/programmes', 'Programmes'],
    ['/rules', 'Rules'],
    ['/channels', 'Channels'],
    ['/archive', 'Archive'],
    ['/log', 'Log'],
    ['/_kit', 'Components'],
    ['/?date=2026-12-24', 'Thursday 24 December'],
  ])('opens %s inside the frame', async (path, heading) => {
    renderAs(path);

    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeVisible();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  it('moves between sections and marks the current one', async () => {
    renderAs('/');

    await userEvent.click(await screen.findByRole('link', { name: 'Programmes' }));

    expect(await screen.findByRole('heading', { name: 'Programmes' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Programmes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Schedule' })).not.toHaveAttribute('aria-current');
  });

  it('asks to sign in after signing out', async () => {
    const me = vi
      .fn<SessionRepository['me']>()
      .mockResolvedValueOnce(EDITOR)
      .mockResolvedValue({ status: 'anonymous' });
    renderAs('/', { sessionRepository: { ...sessionOf(EDITOR), me } });

    await userEvent.click(await screen.findByRole('button', { name: 'editor' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeVisible();
  });

  it('asks a visitor to sign in and return', async () => {
    renderAs('/', { sessionRepository: sessionOf({ status: 'anonymous' }) });

    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/auth/login?next=%2F',
    );
  });

  it('refuses an account without access', async () => {
    renderAs('/', { sessionRepository: sessionOf({ status: 'forbidden' }) });

    expect(await screen.findByRole('heading', { name: 'No access' })).toBeVisible();
  });

  it('offers a retry when the session cannot be read', async () => {
    const me = vi
      .fn<SessionRepository['me']>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(EDITOR);
    renderAs('/', { sessionRepository: { ...sessionOf(EDITOR), me } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not check your session');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { level: 1, name: TODAY })).toBeVisible();
  });

  it('renders the not-found page for unknown URLs', async () => {
    renderAs('/missing');

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible();
    await waitFor(() => {
      expect(document.title).toBe(`Page not found · ${APP_NAME}`);
    });
  });

  it('logs route errors and offers a retry', async () => {
    const logger: Logger = { ...createNoopLogger(), error: vi.fn() };
    // A repository that breaks its contract makes the gate throw during render.
    const me = vi.fn<SessionRepository['me']>().mockResolvedValue(null as never);
    // React reports the render error to the console before the error component takes over.
    vi.mocked(console.error).mockImplementation(() => undefined);
    vi.mocked(console.warn).mockImplementation(() => undefined);
    renderAs('/', { logger, sessionRepository: { ...sessionOf(EDITOR), me } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(logger.error).toHaveBeenCalledWith(
      'Route failed',
      expect.objectContaining({ error: expect.any(TypeError) }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    // The retry renders the route again; the broken repository fails the same way.
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
  });
});
