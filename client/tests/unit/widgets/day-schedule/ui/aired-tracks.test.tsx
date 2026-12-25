import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problem } from '@/shared/mocks/problem';
import { renderApp, TEST_API } from '@tests/support/app';
import { server } from '@tests/support/msw';
import { loaded, openAiring, panel, setClock, TODAY } from '@tests/support/schedule';

const AIRED = `${TEST_API}/api/v1/aired`;

beforeEach(() => {
  setClock('14:20:10');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('what was on air, in the panel of an airing', () => {
  it('lists what an airing has played beside its plan', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', /Dub hours/);

    const list = await panel().findByRole('list', { name: 'Tracks that were on air' });
    const [first] = within(list).getAllByRole('listitem');
    expect(first).toHaveTextContent('13:00');
  });

  it('asks nothing for an airing that has not begun', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', /Club night/);

    expect(panel().queryByRole('region', { name: 'On air' })).not.toBeInTheDocument();
  });

  it('marks what was not in the plan', async () => {
    const { dayRepository } = renderApp('/');
    await loaded();
    const { channels } = await dayRepository.getDate(TODAY);
    const airing = channels[0]?.day?.airings.find(({ start }) => start === 13 * 60);
    server.use(
      http.get(AIRED, () =>
        Response.json({
          items: [
            {
              id: '00000000-0000-4000-8000-000000000999',
              channel_id: 1,
              started_at: `${TODAY}T13:05:00Z`,
              received_at: `${TODAY}T13:05:01Z`,
              airing_id: airing?.id,
              track_key: 'spotify:elsewhere',
              title: 'A surprise',
              artist: 'Somebody',
              programme: null,
              episode: null,
            },
          ],
          next_cursor: null,
        }),
      ),
    );
    await openAiring('Traumprinz', /Dub hours/);

    expect(await panel().findByText('Not in the plan')).toBeInTheDocument();
  });

  it('says that nothing was reported, and retries a failure', async () => {
    renderApp('/');
    await loaded();
    server.use(
      http.get(AIRED, () => problem(500, 'internal', 'Broken'), { once: true }),
      http.get(AIRED, () => Response.json({ items: [], next_cursor: null })),
    );
    await openAiring('Traumprinz', /Dub hours/);

    await userEvent.click(await panel().findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/has reported no track/)).toBeInTheDocument();
  });
});
