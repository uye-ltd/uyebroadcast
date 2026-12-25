import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SessionRepositoryProvider } from '@/entities/session';
import { UiProvider } from '@/shared/ui';
import { UserMenu } from '@/widgets/user-menu/ui/user-menu';
import { createQueryWrapper } from '@tests/support';

async function signOutWith(signOut: () => Promise<void>): Promise<void> {
  render(
    <SessionRepositoryProvider value={{ me: vi.fn(), signOut }}>
      <UiProvider>
        <UserMenu username="igor" />
      </UiProvider>
    </SessionRepositoryProvider>,
    { wrapper: createQueryWrapper() },
  );
  await userEvent.click(screen.getByRole('button', { name: 'igor' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
}

describe('UserMenu', () => {
  it('signs out', async () => {
    const signOut = vi.fn(() => Promise.resolve());
    await signOutWith(signOut);

    await waitFor(() => {
      expect(signOut).toHaveBeenCalledOnce();
    });
  });

  it('says why signing out failed', async () => {
    await signOutWith(() => Promise.reject(new Error('offline')));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not sign out');
  });
});
