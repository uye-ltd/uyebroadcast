import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Menu } from '@/shared/ui/menu/menu';

describe('Menu', () => {
  it('runs an action from the keyboard', async () => {
    const onSelect = vi.fn();
    render(
      <Menu
        trigger={<button type="button">More</button>}
        header="Drift"
        actions={[
          { label: 'Replace', icon: 'refresh', onSelect: vi.fn() },
          { label: 'Delete', onSelect, danger: true },
        ]}
      />,
    );

    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('menuitem', { name: 'Replace' })).toBeInTheDocument();
    await userEvent.keyboard('{End}{Enter}');

    expect(onSelect).toHaveBeenCalledOnce();
  });
});
