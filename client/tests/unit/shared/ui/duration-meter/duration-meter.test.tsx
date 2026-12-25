import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DurationMeter } from '@/shared/ui/duration-meter/duration-meter';
import { fitOf } from '@/shared/ui/duration-meter/fit';

const MINUTE = 60_000;

describe('fitOf', () => {
  it.each([
    [0, 'short'],
    [54.9, 'short'],
    [55, 'noise'],
    [59.9, 'noise'],
    [60, 'full'],
    [65, 'full'],
    [65.1, 'over'],
  ])('%d minutes in an hour with 5 to spare', (minutes, fit) => {
    expect(fitOf(minutes * MINUTE, 60 * MINUTE, 5 * MINUTE)).toBe(fit);
  });
});

describe('DurationMeter', () => {
  it.each([
    [48.5, '48:30 of 1:00:00, 11:30 short'],
    [57.2, '57:12 of 1:00:00, 2:48 of noise at the end'],
    [61, '1:01:00 of 1:00:00, fills the slot'],
    [71.4, '1:11:24 of 1:00:00, 11:24 over, the end is cut'],
  ])('reads %d minutes aloud', (minutes, text) => {
    render(
      <DurationMeter
        label="Tracks"
        totalMs={minutes * MINUTE}
        slotMs={60 * MINUTE}
        toleranceMs={5 * MINUTE}
      />,
    );

    expect(screen.getByRole('meter', { name: 'Tracks' })).toHaveAttribute('aria-valuetext', text);
  });

  it('survives a slot without a length', () => {
    render(<DurationMeter label="Tracks" totalMs={0} slotMs={0} toleranceMs={0} />);

    expect(screen.getByRole('meter')).toHaveTextContent('Fills the slot');
  });
});
