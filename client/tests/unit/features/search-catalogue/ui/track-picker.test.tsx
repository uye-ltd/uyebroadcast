import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '@tests/support';
import { MORNING_EPISODE, renderApp, TEST_API } from '@tests/support/app';

const found = () => screen.findByRole('list', { name: 'Found tracks' });
const addKeys = async () => within(await found()).getAllByRole('button', { name: /^Add/ });

beforeEach(() => {
  sessionStorage.clear();
});

describe('TrackPicker', () => {
  it('moves through the results with the arrows and loads the next page', async () => {
    renderApp(MORNING_EPISODE);
    const [first, second] = await addKeys();

    first?.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(second).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}{ArrowLeft}');
    expect(first).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));

    await waitFor(async () => {
      expect(await addKeys()).toHaveLength(100);
    });
  });

  it('searches releases by year, label, and edition', async () => {
    renderApp(MORNING_EPISODE);
    await found();

    await userEvent.click(screen.getByRole('tab', { name: 'Releases' }));
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Year' }), '1985');
    await userEvent.type(screen.getByRole('textbox', { name: 'Label name' }), 'Warp');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Show all editions' }));

    expect(await screen.findByRole('button', { name: 'Filters (3)' })).toBeVisible();
    await waitFor(() => {
      const list = screen.getByRole('list', { name: 'Found releases' });
      expect(within(list).getAllByRole('button')).toHaveLength(1);
    });
  });

  it('narrows tracks by label and length', async () => {
    renderApp(MORNING_EPISODE);
    await found();

    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.type(screen.getByRole('combobox', { name: 'Label' }), 'warp');
    await userEvent.click(await screen.findByRole('option', { name: /Warp/ }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Year to' }), '1990');
    await userEvent.type(screen.getByRole('textbox', { name: 'Longer than' }), '3');
    await userEvent.type(screen.getByRole('textbox', { name: 'Shorter than' }), '4');

    await waitFor(async () => {
      expect((await addKeys()).length).toBeLessThan(12);
    });
    await userEvent.click(screen.getByRole('button', { name: 'Remove label Warp Records' }));
  });

  it('offers a retry when the search fails', async () => {
    renderApp(MORNING_EPISODE);
    server.use(
      http.get(`${TEST_API}/api/v1/catalogue/releases/:source/:key`, () =>
        HttpResponse.json({ title: 'Broken', status: 500 }, { status: 500 }),
      ),
      http.get(
        `${TEST_API}/api/v1/catalogue/tracks`,
        () => HttpResponse.json({ title: 'Broken', status: 500 }, { status: 500 }),
        { once: true },
      ),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await found()).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: 'Releases' }));
    await userEvent.click(await screen.findByRole('button', { name: /том 1\s*Аквариум/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Broken');
  });
});
