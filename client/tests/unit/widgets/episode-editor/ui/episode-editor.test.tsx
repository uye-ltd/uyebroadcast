import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';

import { server } from '@tests/support';
import { MORNING_EPISODE, renderApp, TEST_API, WALK_EPISODE } from '@tests/support/app';

const tracklist = () => screen.findByRole('list', { name: 'Tracklist' });
const handles = async () => within(await tracklist()).getAllByRole('button', { name: /^Reorder/ });
const firstNames = async (count: number) =>
  (await handles()).slice(0, count).map((key) => key.getAttribute('aria-label'));
const save = () => screen.getByRole('button', { name: 'Save' });
const found = () => screen.findByRole('list', { name: 'Found tracks' });

beforeEach(() => {
  sessionStorage.clear();
});

describe('EpisodeEditor', () => {
  it('reorders from the keyboard, keeping the focus, and saves', async () => {
    renderApp(MORNING_EPISODE);
    const [first, second] = await handles();

    first?.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(second).toHaveFocus();
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');

    await waitFor(async () => {
      expect((await handles())[0]).toHaveFocus();
    });
    expect((await handles())[0]).toHaveAccessibleName(/Дождь .*position 1 of 16/);
    expect(screen.getByText('Unsaved changes')).toBeVisible();
    await userEvent.keyboard('{Control>}s{/Control}');

    expect(await screen.findByText('Saved', { selector: '[role="status"]' })).toBeVisible();
    expect((await handles())[0]).toHaveAccessibleName(/Дождь/);
  });

  it('removes with undo and moves by the menu', async () => {
    renderApp(MORNING_EPISODE);
    const before = await firstNames(3);

    await userEvent.click(screen.getByRole('button', { name: 'Remove Ночной трамвай' }));
    expect(await handles()).toHaveLength(15);
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await firstNames(3)).toEqual(before);
    expect(save()).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Move Ночной трамвай' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move to the end' }));
    expect((await handles()).at(-1)).toHaveAccessibleName(/Ночной трамвай, position 16/);

    (await handles())[0]?.focus();
    await userEvent.keyboard('{Delete}');
    expect(await handles()).toHaveLength(15);
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(await firstNames(3)).toEqual(before);
  });

  it('searches, adds tracks and a release, and marks repeats', async () => {
    renderApp(MORNING_EPISODE);
    await handles();

    await userEvent.type(screen.getByRole('searchbox', { name: /Search the catalogue/ }), 'трамв');
    await waitFor(async () => {
      expect(within(await found()).getAllByRole('button', { name: /^Add/ })).toHaveLength(36);
    });
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{Enter}');
    expect(await handles()).toHaveLength(17);
    expect(screen.getByText('Repeat of 1')).toBeVisible();

    await userEvent.clear(screen.getByRole('searchbox', { name: /Search the catalogue/ }));
    await userEvent.click(screen.getByRole('tab', { name: 'Releases' }));
    await userEvent.click(await screen.findByRole('button', { name: /Тихий час, том 2\s*Кино/ }));
    expect(await screen.findByText(/only 6 of 8 tracks/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Add all 6 tracks' }));
    expect(await handles()).toHaveLength(23);
  });

  it('filters tracks by tag, year, and duration', async () => {
    renderApp(MORNING_EPISODE);
    await found();

    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.type(screen.getByRole('combobox', { name: 'Tag' }), 'du');
    await userEvent.click(await screen.findByRole('option', { name: /dub/ }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Year from' }), '2100');

    expect(await screen.findByText(/Nothing found/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Remove tag dub' }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await found()).toBeVisible();
  });

  it('keeps the tracklist working while the catalogue is unavailable', async () => {
    renderApp(MORNING_EPISODE);
    server.use(
      http.get(`${TEST_API}/api/v1/catalogue/tracks`, () =>
        HttpResponse.json(
          { title: 'Unavailable', status: 503, code: 'catalogue_unavailable' },
          { status: 503 },
        ),
      ),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('The catalogue is unavailable');
    await userEvent.click(screen.getByRole('button', { name: 'Remove Ночной трамвай' }));
    await userEvent.click(save());
    expect(await screen.findByText('15 tracks')).toBeVisible();
    expect(await screen.findByText('Saved', { selector: '[role="status"]' })).toBeVisible();
  });

  it('saves the fields and tells why an episode cannot be ready', async () => {
    renderApp(WALK_EPISODE);
    await handles();

    expect(screen.getByRole('checkbox', { name: 'Ready for air' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByText('2 tracks have no duration.')).toBeVisible();
    await userEvent.click(screen.getByText(/Number, title/));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), '!');
    await userEvent.click(save());

    expect(await screen.findByRole('heading', { level: 1, name: /пешком!$/ })).toBeVisible();
  });

  it('warns that saving returns a ready episode to draft, and does', async () => {
    renderApp(MORNING_EPISODE);
    await handles();

    for (let count = 0; count < 5; count += 1) {
      (await handles())[0]?.focus();
      await userEvent.keyboard('{Delete}');
    }
    expect(screen.getByText(/Saving will return this episode to draft/)).toBeVisible();
    await userEvent.click(save());

    expect(await screen.findByText('Saved as a draft')).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Ready for air' })).not.toBeChecked();
  });

  it('keeps the edits when someone else saved, and writes them over on request', async () => {
    const { episodeRepository } = renderApp(MORNING_EPISODE);
    await handles();
    const id = MORNING_EPISODE.split('/').at(-1) ?? '';

    await userEvent.click(screen.getByRole('button', { name: 'Remove Ночной трамвай' }));
    const other = await episodeRepository.get(id);
    await episodeRepository.update(id, { ...other, title: 'Theirs' }, other.version);
    await userEvent.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this');
    expect(await handles()).toHaveLength(15);
    await userEvent.click(screen.getByRole('button', { name: 'Keep my edits' }));
    await userEvent.click(save());
    expect(await screen.findByText('Saved', { selector: '[role="status"]' })).toBeVisible();
    await expect(episodeRepository.get(id)).resolves.toMatchObject({ title: null });
  });

  it('asks before leaving with unsaved edits', async () => {
    renderApp(MORNING_EPISODE);
    await handles();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Ночной трамвай' }));

    await userEvent.click(screen.getByRole('link', { name: 'Programmes' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await handles()).toHaveLength(15);
    await userEvent.click(screen.getByRole('link', { name: 'Programmes' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Discard and leave' }));

    expect(await screen.findByRole('heading', { name: 'Programmes' })).toBeVisible();
    expect(sessionStorage).toHaveLength(0);
  });

  it('asks to sign in when the session ends, and brings the edits back afterwards', async () => {
    renderApp(MORNING_EPISODE);
    await handles();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Ночной трамвай' }));
    const signedOut = () => new HttpResponse(null, { status: 401 });
    server.use(http.all(`${TEST_API}/api/v1/*`, signedOut));

    await userEvent.click(save());
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeVisible();

    expect(sessionStorage).toHaveLength(1);
    renderApp(MORNING_EPISODE);
    expect(await screen.findByText(/not saved last time are back/)).toBeVisible();
    expect(await handles()).toHaveLength(15);
  });

  it('says that the episode could not be loaded', async () => {
    renderApp(`${MORNING_EPISODE}0`);

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the episode');
  });

  it('saves the number and description, and refuses a taken number', async () => {
    renderApp(MORNING_EPISODE);
    await handles();
    server.use(
      http.put(
        `${TEST_API}/api/v1/episodes/:id`,
        () =>
          HttpResponse.json(
            { title: 'Taken', status: 409, code: 'episode_number_taken' },
            { status: 409 },
          ),
        { once: true },
      ),
    );

    await userEvent.click(screen.getByText(/Number, title/));
    const number = screen.getByRole('textbox', { name: 'Number' });
    await userEvent.clear(number);
    expect(save()).toBeDisabled();
    await userEvent.type(number, '7');
    await userEvent.type(screen.getByRole('textbox', { name: 'Description' }), 'x');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Ready for air' }));
    await userEvent.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('already has an episode');
    await userEvent.click(save());

    expect(await screen.findByRole('heading', { level: 1, name: 'Episode 7' })).toBeVisible();
  });
});
