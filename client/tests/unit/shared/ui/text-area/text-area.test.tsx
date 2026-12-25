import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { TextArea } from '@/shared/ui/text-area/text-area';

describe('TextArea', () => {
  it('reports the text', async () => {
    const onValueChange = vi.fn();
    render(<TextArea label="Description" value="" onValueChange={onValueChange} />);

    await userEvent.type(screen.getByRole('textbox', { name: 'Description' }), 'a');

    expect(onValueChange.mock.lastCall?.[0]).toBe('a');
  });
});
