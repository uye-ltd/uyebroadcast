import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DateField } from '@/shared/ui';

describe('DateField', () => {
  it('reports whole dates and a cleared field only', async () => {
    const change = vi.fn();
    render(<DateField label="From" value="2026-12-25" onValueChange={change} />);
    const field = screen.getByLabelText('From');

    await userEvent.clear(field);
    expect(change).toHaveBeenLastCalledWith('');
    await userEvent.type(field, '2026-12-28');
    expect(change).toHaveBeenLastCalledWith('2026-12-28');
    expect(change).toHaveBeenCalledTimes(2);
  });
});
