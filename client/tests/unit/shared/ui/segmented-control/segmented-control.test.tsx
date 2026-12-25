import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { SegmentedControl } from '@/shared/ui/segmented-control/segmented-control';

function Harness(): ReactNode {
  const [value, setValue] = useState('week');
  return (
    <SegmentedControl
      label="View"
      options={[
        { value: 'week', label: 'Week' },
        { value: 'dates', label: 'Dates' },
      ]}
      value={value}
      onValueChange={setValue}
    />
  );
}

describe('SegmentedControl', () => {
  it('holds one key down and moves with the arrow keys', async () => {
    render(<Harness />);
    expect(screen.getByRole('radiogroup', { name: 'View' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Week' })).toBeChecked();

    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight}');

    expect(screen.getByRole('radio', { name: 'Dates' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Week' })).not.toBeChecked();
  });
});
