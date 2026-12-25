import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '@tests/support';
import { MORNING, renderApp, TEST_API } from '@tests/support/app';

const PAGES = [
  ['programmes', '/programmes'],
  ['episodes', `/programmes/${MORNING}`],
] as const;

describe('paged lists', () => {
  it.each(PAGES)('stops asking for more %s after a page has failed', async (list, path) => {
    let requests = 0;
    renderApp(path);
    server.use(
      http.get(`${TEST_API}/api/v1/${list}`, ({ request }) => {
        requests += 1;
        return new URL(request.url).searchParams.has('cursor')
          ? HttpResponse.json({ title: 'Broken', status: 500 }, { status: 500 })
          : HttpResponse.json({ items: [], next_cursor: 'next' });
      }),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Load more' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load');
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(requests).toBe(2);
  });
});
