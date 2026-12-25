import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { IconButton } from '@/shared/ui/icon-button/icon-button';

describe('IconButton', () => {
  it('is named by its label, which it shows on focus', async () => {
    const onClick = vi.fn();
    render(<IconButton icon="close" label="Remove" onClick={onClick} />);

    await userEvent.tab();
    expect(await screen.findByText('Remove')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(onClick).toHaveBeenCalledOnce();
  });
});
