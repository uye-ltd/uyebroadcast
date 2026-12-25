import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DayBlock } from '@/shared/ui';

const LINES = [
  { key: 'a', text: 'Crates', strong: true, swatch: 'red' },
  { key: 'b', text: '#13' },
  { key: 'c', text: '30 tracks' },
];

const show = (height: number) =>
  render(
    <DayBlock
      name="18:00–20:00 Crates"
      time="18:00"
      lines={LINES}
      grounds={[{ key: 'ground', weight: 1, fill: 'red' }]}
      stripe="red"
      height={height}
      onOpen={vi.fn()}
    />,
  );

describe('DayBlock', () => {
  it.each([
    [10, 'bar', 1],
    [20, 'line', 1],
    [50, 'full', 2],
    [200, 'full', 3],
  ])('fits its text into %i pixels', (height, detail, lines) => {
    show(height);

    const block = screen.getByRole('button', { name: '18:00–20:00 Crates' });
    expect(block).toHaveAttribute('data-detail', detail);
    expect(LINES.filter(({ text }) => screen.queryByText(text) !== null)).toHaveLength(lines);
  });
});
