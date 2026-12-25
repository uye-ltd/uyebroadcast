import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Popover } from '@/shared/ui/popover/popover';

describe('Popover', () => {
  it('opens a named dialog from its trigger and closes on Escape', async () => {
    render(
      <Popover trigger={<button type="button">Drift</button>} title="Drift, 21:00">
        Episode 12
      </Popover>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Drift' }));
    expect(await screen.findByRole('dialog', { name: 'Drift, 21:00' })).toHaveTextContent(
      'Episode 12',
    );
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
