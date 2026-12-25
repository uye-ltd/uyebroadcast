import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '@tests/support';
import { MORNING, renderApp, TEST_API, WALK } from '@tests/support/app';

const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name });
const save = () => screen.getByRole('button', { name: 'Save' });

beforeEach(() => {
  sessionStorage.clear();
});

describe('programmes', () => {
  it('searches and shows the archived ones', async () => {
    renderApp('/programmes');
    const table = await screen.findByRole('table', { name: 'Programmes' });
    expect(within(table).getByRole('link', { name: 'Утренняя гимнастика' })).toBeVisible();
    expect(within(table).queryByRole('link', { name: 'Архивные записи' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Archived' }));
    expect(await screen.findByRole('link', { name: 'Архивные записи' })).toBeVisible();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search programmes' }), 'zzz');
    expect(await screen.findByText(/Nothing matches/)).toBeVisible();
  });

  it('creates a programme and an episode', async () => {
    renderApp('/programmes');

    await userEvent.click(await screen.findByRole('button', { name: 'New programme' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create programme' }));
    expect(screen.getByText('Give the programme a title.')).toBeVisible();
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Вечер');
    await userEvent.click(screen.getByRole('button', { name: 'Create programme' }));

    expect(await heading('Вечер')).toBeVisible();
    expect(await screen.findByText('No episodes yet')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'New episode' }));
    expect(await heading('Episode 1')).toBeVisible();
  });

  it('saves the fields and reports episodes returned to draft', async () => {
    renderApp(`/programmes/${MORNING}`);
    await heading('Утренняя гимнастика');

    const length = screen.getByRole('textbox', { name: 'Length' });
    await userEvent.clear(length);
    await userEvent.type(length, '600');
    await userEvent.tab();
    await userEvent.type(screen.getByRole('textbox', { name: 'Description' }), 'Бодро');
    await userEvent.click(screen.getByRole('radio', { name: 'Soft start' }));
    await userEvent.click(save());

    expect(await screen.findByText(/back to draft: episodes 1/)).toBeVisible();
    expect(await screen.findByText('Saved', { selector: '[role="status"]' })).toBeVisible();
  });

  it('explains a taken slug and keeps the edits', async () => {
    renderApp(`/programmes/${MORNING}`);
    await heading('Утренняя гимнастика');

    const slug = screen.getByRole('textbox', { name: 'Slug' });
    await userEvent.clear(slug);
    await userEvent.type(slug, 'programme-01');
    await userEvent.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent('Another programme has this slug');
    expect(slug).toHaveValue('programme-01');
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(slug).toHaveValue('programme-02');
  });

  it('offers to reload when someone else saved first', async () => {
    const { programmeRepository } = renderApp(`/programmes/${MORNING}`);
    await heading('Утренняя гимнастика');

    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), ' 2');
    const other = await programmeRepository.get(MORNING);
    await programmeRepository.update(MORNING, { ...other, title: 'Theirs' }, other.version);
    await userEvent.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this');
    await userEvent.click(screen.getByRole('button', { name: 'Reload and drop my edits' }));
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Theirs');
  });

  it('refuses to delete a programme with episodes, then archives it', async () => {
    renderApp(`/programmes/${WALK}`);
    await heading(/Долгая/);

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('has episodes');
    await userEvent.click(screen.getByRole('button', { name: 'Archive' }));

    expect(await screen.findByRole('button', { name: 'Unarchive' })).toBeVisible();
  });

  it('deletes a programme without episodes', async () => {
    renderApp('/programmes/00000000-0000-4000-8000-000000000003');
    await heading('Архивные записи');

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );

    expect(await heading('Programmes')).toBeVisible();
  });

  it('uploads and removes a cover', async () => {
    renderApp(`/programmes/${MORNING}`);
    await heading('Утренняя гимнастика');

    await userEvent.upload(
      screen.getByLabelText('Cover file'),
      new File(['x'], 'cover.png', { type: 'image/png' }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Remove cover' }));
    expect(screen.getByRole('button', { name: 'Upload cover' })).toBeVisible();
  });

  it('says that the programme could not be loaded', async () => {
    renderApp('/programmes/00000000-0000-4000-8000-000000000009');

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the programme');
  });

  it('keeps the edits over a newer version on request', async () => {
    const { programmeRepository } = renderApp(`/programmes/${MORNING}`);
    await heading('Утренняя гимнастика');

    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), ' 2');
    const other = await programmeRepository.get(MORNING);
    await programmeRepository.update(MORNING, { ...other, description: 'Theirs' }, other.version);
    await userEvent.click(save());
    await userEvent.click(await screen.findByRole('button', { name: 'Keep my edits' }));
    await userEvent.click(save());

    expect(await heading('Утренняя гимнастика 2')).toBeVisible();
  });

  it('explains a locked length and asks before leaving', async () => {
    renderApp(`/programmes/${MORNING}`);
    await heading('Утренняя гимнастика');
    server.use(
      http.put(`${TEST_API}/api/v1/programmes/:id`, () =>
        HttpResponse.json(
          { title: 'Locked', status: 409, code: 'programme_duration_locked' },
          { status: 409 },
        ),
      ),
    );

    await userEvent.type(screen.getByRole('textbox', { name: 'Description' }), 'x');
    await userEvent.click(screen.getByRole('radio', { name: 'Violet' }));
    await userEvent.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('its length is fixed');

    await userEvent.click(screen.getByRole('link', { name: 'Programmes' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('link', { name: 'Programmes' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Discard and leave' }));
    expect(await heading('Programmes')).toBeVisible();
  });

  it('offers a retry when the lists cannot be read', async () => {
    renderApp(`/programmes/${MORNING}`);
    server.use(
      http.get(
        `${TEST_API}/api/v1/episodes`,
        () => HttpResponse.json({ title: 'Broken', status: 500 }, { status: 500 }),
        { once: true },
      ),
      http.get(
        `${TEST_API}/api/v1/programmes`,
        () => HttpResponse.json({ title: 'Broken', status: 500 }, { status: 500 }),
        { once: true },
      ),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table', { name: 'Episodes' })).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Programmes' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table', { name: 'Programmes' })).toBeVisible();
  });
});
