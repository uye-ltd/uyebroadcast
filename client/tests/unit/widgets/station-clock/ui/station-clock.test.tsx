import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StationClock } from '@/widgets/station-clock/ui/station-clock';

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 25, 14, 32, 7, 400) });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('StationClock', () => {
  it('shows UTC and ticks on whole seconds', () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(0);
    render(<StationClock />);
    expect(screen.getByRole('time')).toHaveTextContent('14:32:07');

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByRole('time')).toHaveTextContent('14:32:08');

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('time')).toHaveTextContent('14:32:09');
    expect(screen.queryByText(/your time/)).not.toBeInTheDocument();
  });

  it('adds the local time when it differs', () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-180);
    render(<StationClock />);

    expect(screen.getByText(/^\d\d:\d\d your time$/)).toBeInTheDocument();
  });
});
