import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { KitPage } from '@/pages/kit/ui/kit-page';
import { UiProvider } from '@/shared/ui';

describe('KitPage', () => {
  it('shows the components with their windows and messages', async () => {
    render(
      <UiProvider>
        <KitPage />
      </UiProvider>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Dialog' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Create' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirmation' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Deleted')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Failure message' }));

    expect(
      await screen.findByText('Could not save the day', { selector: 'h2' }),
    ).toBeInTheDocument();
  });
});
