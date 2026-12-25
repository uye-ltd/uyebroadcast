import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Switch } from '@/shared/ui/switch/switch';

describe('Switch', () => {
  it('reports the new state', async () => {
    const onCheckedChange = vi.fn();
    render(<Switch label="Crossfade" checked onCheckedChange={onCheckedChange} />);

    await userEvent.click(screen.getByRole('switch', { name: 'Crossfade' }));

    expect(onCheckedChange.mock.lastCall?.[0]).toBe(false);
  });
});
