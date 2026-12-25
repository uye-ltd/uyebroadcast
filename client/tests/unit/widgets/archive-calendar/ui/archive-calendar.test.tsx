import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problem } from '@/shared/mocks/problem';
import { renderApp, TEST_API } from '@tests/support/app';
import { server } from '@tests/support/msw';
import { setClock } from '@tests/support/schedule';

const inMonth = async (name: string) => {
  const region = await screen.findByRole('region', { name });
  return within(region);
};

const more = () => userEvent.click(screen.getByRole('button', { name: 'Load more' }));

beforeEach(() => {
  setClock('14:20:10');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ArchiveCalendar', () => {
  it('lists the days that are over with what each channel had, and opens one', async () => {
    renderApp('/archive');

    const december = await screen.findByRole('region', { name: 'December 2026' });
    expect(within(december).getAllByRole('link')).toHaveLength(24);
    expect(
      within(december).getByRole('link', {
        name: 'Thursday 24 December: Traumprinz complete, Yurets incomplete',
      }),
    ).toHaveAttribute('href', '/?date=2026-12-24');
    expect(
      within(december).getByRole('link', {
        name: 'Tuesday 8 December: Traumprinz not built, Yurets complete',
      }),
    ).toBeInTheDocument();

    await userEvent.click(within(december).getByRole('link', { name: /Thursday 24 December/ }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Thursday 24 December' }),
    ).toBeInTheDocument();
  });

  it('loads earlier months, and asks before looking past an empty one', async () => {
    renderApp('/archive');
    await inMonth('December 2026');

    await more();
    await inMonth('November 2026');
    await more();
    await inMonth('October 2026');
    await more();
    const september = await screen.findByRole('region', { name: 'September 2026' });
    expect(within(september).getByText('No days were built in this month.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Look a month further back' }));
    expect(await screen.findByRole('region', { name: 'August 2026' })).toBeInTheDocument();
  });

  it('says so when there is nothing yet', async () => {
    renderApp('/archive');
    server.use(http.get(`${TEST_API}/api/v1/days`, () => Response.json({ items: [] })));

    expect(
      await screen.findByRole('heading', { name: 'No past days to show' }),
    ).toBeInTheDocument();
  });

  it('retries a month that did not load', async () => {
    renderApp('/archive');
    await inMonth('December 2026');
    server.use(
      http.get(`${TEST_API}/api/v1/days`, () => problem(500, 'internal', 'Broken'), { once: true }),
    );

    await more();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'November 2026' })).toBeInTheDocument();
  });

  it('retries the first month', async () => {
    renderApp('/archive');
    server.use(
      http.get(`${TEST_API}/api/v1/days`, () => problem(500, 'internal', 'Broken'), { once: true }),
    );

    await userEvent.click(await screen.findByRole('button', { name: /try again/i }));
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'December 2026' })).toBeInTheDocument();
    });
  });
});
