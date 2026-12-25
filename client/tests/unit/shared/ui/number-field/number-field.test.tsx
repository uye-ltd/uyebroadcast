import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { NumberField } from '@/shared/ui/number-field/number-field';

function Harness(): ReactNode {
  const [value, setValue] = useState<number | null>(60);
  return (
    <NumberField
      label="Length"
      unit="min"
      max={90}
      step={15}
      value={value}
      onValueChange={setValue}
    />
  );
}

describe('NumberField', () => {
  it('steps with the arrow keys up to the limit', async () => {
    render(<Harness />);
    const input = screen.getByRole('textbox', { name: 'Length' });

    await userEvent.click(input);
    await userEvent.keyboard('{ArrowUp}');
    expect(input).toHaveValue('75');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(input).toHaveValue('90');
  });
});
