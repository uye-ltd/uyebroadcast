import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { DayStudyPage } from '@/pages/kit/ui/day-study-page';

const airing = (column: string, text: RegExp): HTMLElement => {
  const item = within(screen.getByRole('list', { name: column }))
    .getAllByRole('listitem')
    .find((candidate) => text.test(candidate.textContent));
  if (item === undefined) {
    throw new Error(`No airing ${String(text)}`);
  }
  return item;
};

describe('DayStudyPage', () => {
  it('says every state of an airing in words', () => {
    render(<DayStudyPage />);

    expect(airing('Channel 1', /^14:00/)).toHaveTextContent('Edited by hand');
    expect(airing('Channel 1', /^14:00/)).toHaveTextContent('On air');
    expect(airing('Channel 1', /^15:30/)).toHaveTextContent('cannot be changed');
    expect(airing('Channel 1', /^16:00/)).toHaveTextContent('The episode has changed since');
    expect(airing('Channel 1', /^20:00/)).toHaveTextContent('hard start');
    expect(airing('Channel 2', /^17:00/)).toHaveTextContent('17:00 to 18:00, no ready episode');
  });

  it('shows less in a lower block', async () => {
    render(<DayStudyPage />);
    expect(airing('Channel 1', /^05:00/)).toHaveTextContent('Episode 3');

    await userEvent.click(screen.getByRole('radio', { name: 'Compact' }));

    expect(airing('Channel 1', /^13:15/)).not.toHaveTextContent('Episode');
  });
});
