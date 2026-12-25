import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problem } from '@/shared/mocks/problem';
import { renderApp, TEST_API } from '@tests/support/app';
import { server } from '@tests/support/msw';
import { panel, setClock, TODAY, YESTERDAY } from '@tests/support/schedule';

const AIRED = `${TEST_API}/api/v1/aired`;

const day = async (name: string) => within(await screen.findByRole('region', { name }));

const rows = async () => (await day('Friday 25 December')).getAllByRole('listitem');

beforeEach(() => {
  setClock('14:20:10');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AiredLog', () => {
  it('lists what was played, the newest first, and loads more', async () => {
    renderApp('/log');

    const first = await rows();
    expect(first).toHaveLength(50);
    expect(first[0]).toHaveTextContent(/14:\d\d/);
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await vi.waitFor(async () => {
      expect(await rows()).toHaveLength(100);
    });
  });

  it('marks the rotation of the radio apart from airings', async () => {
    renderApp(`/log?channel=2&since=${YESTERDAY}&until=${YESTERDAY}`);

    expect((await screen.findAllByText('Radio rotation')).length).toBeGreaterThan(0);
  });

  it('opens the airing of a play on the schedule', async () => {
    renderApp('/log?channel=1');

    const [link] = (await day('Friday 25 December')).getAllByRole('link', { name: /Dub hours/ });
    await userEvent.click(link!);

    expect(
      await screen.findByRole('list', { name: 'Tracks that were on air' }),
    ).toBeInTheDocument();
    await userEvent.click(panel().getAllByRole('button', { name: 'Close' })[0]!);
    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows every play of one track, and all again', async () => {
    renderApp('/log');

    const [track] = (await day('Friday 25 December')).getAllByRole('link', {
      name: /every play of it/,
    });
    const title = track!.textContent;
    await userEvent.click(track!);

    expect(await screen.findByText(/Only the plays of/)).toHaveTextContent(title);
    await userEvent.click(screen.getByRole('button', { name: 'Show every track' }));
    await vi.waitFor(() => {
      expect(screen.queryByText(/Only the plays of/)).not.toBeInTheDocument();
    });
  });

  it('narrows by channel and dates, and clears the filters', async () => {
    renderApp('/log');
    await rows();

    await userEvent.click(screen.getByRole('combobox', { name: 'Channel' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Yurets' }));
    await userEvent.type(screen.getByLabelText('From'), '2026-12-26');
    await userEvent.type(screen.getByLabelText('To'), '2026-12-20');

    expect(await screen.findByText('Earlier than From')).toBeInTheDocument();
    expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('From'));
    await userEvent.clear(screen.getByLabelText('To'));
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await rows()).toHaveLength(50);
  });

  it('explains an empty log and an airing that is gone', async () => {
    renderApp('/log');
    server.use(
      http.get(AIRED, () => Response.json({ items: [], next_cursor: null }), { once: true }),
    );

    expect(await screen.findByText(/may arrive late/)).toBeInTheDocument();
  });

  it('shows plays of an unknown airing and channel', async () => {
    renderApp('/log');
    server.use(
      http.get(AIRED, () =>
        Response.json({
          items: [
            {
              id: '00000000-0000-4000-8000-000000000999',
              channel_id: 9,
              started_at: `${TODAY}T10:00:00Z`,
              received_at: `${TODAY}T10:00:01Z`,
              airing_id: '00000000-0000-4000-8000-000000000998',
              track_key: null,
              title: 'Untagged',
              artist: 'Somebody',
              programme: null,
              episode: null,
            },
          ],
          next_cursor: null,
        }),
      ),
    );

    expect(await screen.findByText('Airing no longer known')).toBeInTheDocument();
    expect(screen.getByText('Channel 9')).toBeInTheDocument();
  });

  it('retries after a failure', async () => {
    renderApp('/log');
    server.use(http.get(AIRED, () => problem(500, 'internal', 'Broken'), { once: true }));

    await userEvent.click(await screen.findByRole('button', { name: /try again/i }));
    expect(await rows()).toHaveLength(50);

    server.use(http.get(AIRED, () => problem(500, 'internal', 'Broken'), { once: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await vi.waitFor(async () => {
      expect(await rows()).toHaveLength(100);
    });
  });
});
