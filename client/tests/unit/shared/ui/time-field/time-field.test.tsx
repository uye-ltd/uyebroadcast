import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { TimeField } from '@/shared/ui/time-field/time-field';

function Harness({
  initial,
  onChange,
}: {
  readonly initial: number;
  readonly onChange?: (value: number) => void;
}): ReactNode {
  const [value, setValue] = useState(initial);
  return (
    <TimeField
      label="Starts at"
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

const field = (): HTMLElement => screen.getByRole('textbox', { name: 'Starts at' });

describe('TimeField', () => {
  it('reads a typed time on Enter and on leaving', async () => {
    const onChange = vi.fn();
    render(<Harness initial={0} onChange={onChange} />);

    await userEvent.clear(field());
    await userEvent.type(field(), '2130');
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');

    expect(onChange).toHaveBeenLastCalledWith(1290);
    expect(field()).toHaveValue('21:30');

    await userEvent.clear(field());
    await userEvent.type(field(), '7');
    await userEvent.tab();
    expect(field()).toHaveValue('07:00');
  });

  it('keeps what is not a time and explains the format', async () => {
    const onChange = vi.fn();
    render(<Harness initial={60} onChange={onChange} />);

    await userEvent.clear(field());
    await userEvent.type(field(), 'late');
    await userEvent.tab();

    expect(onChange).not.toHaveBeenCalled();
    expect(field()).toHaveValue('late');
    expect(field()).toBeInvalid();
    expect(screen.getByText('Use a time like 21:30')).toBeInTheDocument();
  });

  it('moves to round times with the arrow keys and stops at the ends of the day', async () => {
    render(<Harness initial={1433} />);

    await userEvent.click(field());
    await userEvent.keyboard('{ArrowUp}');
    expect(field()).toHaveValue('23:55');
    await userEvent.keyboard('{ArrowUp}{ArrowUp}');
    expect(field()).toHaveValue('24:00');
    await userEvent.keyboard('{ArrowDown}');
    expect(field()).toHaveValue('23:55');
  });
});
