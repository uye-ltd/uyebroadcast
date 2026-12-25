import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '@tests/support';
import { renderApp, TEST_API } from '@tests/support/app';

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const field = (name: string) => screen.getByRole('textbox', { name });
const channels = () => screen.findByRole('list', { name: 'Channels' });
const titles = async () =>
  within(await channels())
    .getAllByRole('heading')
    .map((heading) => heading.textContent);

beforeEach(() => {
  sessionStorage.clear();
});

describe('channels', () => {
  it('creates a channel after checking it, and warns about the restart', async () => {
    renderApp('/channels');
    await channels();

    await press('New channel');
    expect(screen.getByText(/Saving this restarts the radio stream/)).toBeVisible();
    await press('Create channel');
    expect(screen.getByText('Give the channel a title.')).toBeVisible();
    await userEvent.type(field('Title'), 'Ночной');
    await userEvent.type(field('Slug'), 'yurets');
    await userEvent.type(field('Tags'), 'ambient, night');
    await userEvent.click(screen.getByRole('radio', { name: 'Red' }));
    await press('Create channel');
    expect(await screen.findByText('Another channel has this slug')).toBeVisible();

    await userEvent.clear(field('Slug'));
    await userEvent.type(field('Slug'), 'night');
    await press('Create channel');
    expect(await screen.findByText('Red, night, no crossfade, tags: ambient, night')).toBeVisible();
    expect(await titles()).toEqual(['Traumprinz', 'Yurets', 'Ночной']);
  });

  it('edits without a restart warning unless the stream is concerned', async () => {
    renderApp('/channels');
    await channels();

    await press('Edit Yurets');
    await userEvent.type(field('Title'), ' FM');
    expect(screen.queryByText(/Saving this restarts/)).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole('textbox', { name: 'Crossfade' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Crossfade' }), '6');
    await userEvent.tab();
    expect(screen.getByText(/Saving this restarts/)).toBeVisible();
    await press('Save');

    expect(await screen.findByText('Red, yurets, crossfade 6 s')).toBeVisible();
    expect(await titles()).toContain('Yurets FM');
  });

  it('asks before dropping edits', async () => {
    renderApp('/channels');
    await channels();

    await press('Edit Yurets');
    await userEvent.type(field('Title'), '!');
    await press('Cancel');
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await press('Edit Yurets');
    expect(field('Title')).toHaveValue('Yurets');
    await press('Cancel');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('asks before leaving the screen with edits', async () => {
    renderApp('/channels');
    await channels();
    await press('Edit Yurets');
    await userEvent.type(field('Title'), '!');

    fireEvent.click(screen.getByRole('link', { name: 'Log', hidden: true }));
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Discard and leave',
      }),
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Log' })).toBeVisible();
  });

  it('opens the rules of a channel', async () => {
    renderApp('/channels');
    await channels();

    await userEvent.click(screen.getByRole('link', { name: 'Rules of Yurets' }));

    expect(await screen.findByRole('radio', { name: 'Yurets' })).toBeChecked();
  });

  it('shows a newer version and saves over it when asked', async () => {
    const { channelRepository } = renderApp('/channels');
    await channels();
    await press('Edit Yurets');
    await userEvent.type(field('Title'), ' mine');
    const [, other] = await channelRepository.list();
    await channelRepository.update(2, { ...other!, title: 'Theirs' }, 1);

    await press('Save');
    expect(await screen.findByText(/Someone else changed this/)).toBeVisible();
    await press('Keep my edits');
    await press('Save');

    await waitFor(async () => {
      expect(await titles()).toContain('Yurets mine');
    });
  });

  it('reorders', async () => {
    renderApp('/channels');
    await channels();

    await press('Move Yurets up');

    await waitFor(async () => {
      expect(await titles()).toEqual(['Yurets', 'Traumprinz']);
    });
  });

  it('archives and restores, keeping at least one channel', async () => {
    renderApp('/channels');
    await channels();

    await press('Archive Yurets');
    await press('Archive');
    expect(await screen.findByRole('list', { name: 'Archived channels' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Archive Traumprinz' })).toBeDisabled();
    await press('Restore Yurets');
    await press('Restore');

    await waitFor(async () => {
      expect(await titles()).toHaveLength(2);
    });
  });

  it('reports refusals and failures', async () => {
    renderApp('/channels');
    server.use(
      http.post(`${TEST_API}/api/v1/channels/2/archive`, () =>
        HttpResponse.json({ title: 'No', status: 500 }, { status: 500 }),
      ),
      http.put(`${TEST_API}/api/v1/channels/:id`, () =>
        HttpResponse.json({ title: 'Broken', status: 500 }, { status: 500 }),
      ),
    );
    await channels();

    await press('Move Yurets up');
    expect(await screen.findByText(/saved only in part/)).toBeVisible();
    await press('Archive Yurets');
    await press('Archive');
    expect(await screen.findAllByText('Could not archive')).not.toHaveLength(0);
  });

  it('offers to retry when the list cannot be read', async () => {
    let fail = true;
    renderApp('/channels');
    server.use(
      http.get(`${TEST_API}/api/v1/channels`, () =>
        fail
          ? HttpResponse.json({ title: 'Broken', status: 500 }, { status: 500 })
          : HttpResponse.json({ items: [] }),
      ),
    );
    expect(await screen.findByText('Could not load the channels')).toBeVisible();
    fail = false;
    await press('Try again');
    expect(await screen.findByText('No channels yet')).toBeVisible();
  });
});
