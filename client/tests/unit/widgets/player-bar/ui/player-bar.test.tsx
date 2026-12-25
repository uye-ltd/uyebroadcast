import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MORNING_EPISODE, renderApp } from '@tests/support/app';

beforeEach(() => {
  // There is no audio output here; the element's own events are fired by hand.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue();
});

describe('PlayerBar', () => {
  it('plays within the list it was started from', async () => {
    renderApp(MORNING_EPISODE);
    const list = await screen.findByRole('list', { name: 'Tracklist' });

    await userEvent.click(within(list).getByRole('button', { name: 'Play Ночной трамвай' }));
    const player = screen.getByRole('region', { name: 'Player' });
    const audio = screen.getByLabelText<HTMLAudioElement>('Player audio');
    expect(audio).toHaveAttribute('src', 'http://localhost:3000/api/v1/audio/spotify%3Amock0');
    expect(within(player).getByText('Ночной трамвай')).toBeVisible();
    expect(within(player).getByRole('button', { name: 'Previous track' })).toBeDisabled();

    await userEvent.click(within(player).getByRole('button', { name: 'Next track' }));
    expect(within(player).getByText(/Дождь/)).toBeVisible();
    fireEvent.ended(audio);
    expect(within(player).getByText('Roygbiv')).toBeVisible();
    await userEvent.click(within(player).getByRole('button', { name: 'Previous track' }));

    await userEvent.click(within(player).getByRole('button', { name: 'Pause' }));
    expect(within(player).getByRole('button', { name: 'Play' })).toBeVisible();
    fireEvent.play(audio);
    expect(within(player).getByRole('button', { name: 'Pause' })).toBeVisible();
    fireEvent.pause(audio);
    fireEvent.timeUpdate(audio);
    fireEvent.change(within(player).getByRole('slider', { name: 'Seek' }), {
      target: { value: '1' },
    });
    fireEvent.error(audio);
    expect(within(player).getByRole('alert')).toHaveTextContent('Could not play this track');

    await userEvent.click(within(player).getByRole('button', { name: 'Close player' }));
    expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument();
  });

  it('says why a track cannot be played', async () => {
    renderApp(MORNING_EPISODE);
    const list = await screen.findByRole('list', { name: 'Tracklist' });

    const key = within(list).getByRole('button', { name: /Play Тихий час\. There is no audio/ });
    expect(key).toHaveAttribute('aria-disabled', 'true');
  });
});
