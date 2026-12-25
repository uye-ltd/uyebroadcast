import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ColorPicker } from '@/shared/ui/color-picker/color-picker';

describe('ColorPicker', () => {
  it('names the group and the swatches and reports the choice', async () => {
    const onValueChange = vi.fn();
    render(<ColorPicker label="Colour" value="#6B9EFD" onValueChange={onValueChange} />);

    expect(screen.getByRole('radiogroup', { name: 'Colour' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Blue' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Green' }));

    expect(onValueChange.mock.lastCall?.[0]).toBe('#38bd5a');
  });

  it('keeps a color from outside the palette', () => {
    render(<ColorPicker label="Colour" value="#123456" onValueChange={vi.fn()} />);

    expect(screen.getByRole('radio', { name: 'Custom #123456' })).toBeChecked();
    expect(screen.getAllByRole('radio')).toHaveLength(13);
  });
});
