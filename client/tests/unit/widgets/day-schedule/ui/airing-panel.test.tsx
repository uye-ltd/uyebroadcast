import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DayRepository } from '@/entities/day';
import { server } from '@tests/support';
import { renderApp, TEST_API } from '@tests/support/app';
import {
  blocks,
  choose,
  closed,
  column,
  confirm,
  loaded,
  moveClock,
  openAiring,
  panel,
  press,
  setClock,
  TODAY,
  TOMORROW,
  type,
} from '@tests/support/schedule';

const CRATES = /^18:00–20:00 Crates/;

/** Another editor changes the first channel: deletes the airing that starts at a minute. */
async function theyDelete({ dayRepository }: { dayRepository: DayRepository }, start: number) {
  const day = (await dayRepository.getDate(TODAY)).channels[0]!.day!;
  await dayRepository.remove(
    day,
    day.version,
    day.airings.find((item) => item.start === start)!.id,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  setClock('14:20:10');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('an airing', () => {
  it('shows what it plays and asks nothing on closing', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);

    expect(panel().getByText(/#13 Tapes from Omsk, 18:00–20:00 on Traumprinz/)).toBeVisible();
    expect(panel().getByText('30 tracks')).toBeVisible();
    expect(panel().getByRole('link', { name: 'Open the episode' })).toBeVisible();
    await press('Close');
    await closed();
  });

  it('says before saving which time empties and that the tracks are too short', async () => {
    renderApp(`/?date=${TOMORROW}`);
    await loaded();
    await openAiring('Yurets', /^19:00–22:00 Lost house/);

    await type('Starts, UTC', '18:30');
    expect(panel().getByText(/^The tracks are 27:06 short/)).toBeVisible();
    await type('Starts, UTC', '19:10');
    expect(panel().getByText(/Leaves 19:00–19:10 empty/)).toBeVisible();
  });

  it.each([
    ['Starts, UTC', '17:30', /Runs into 15:00 Echo unit #19 Harbour lights/],
    ['Starts, UTC', '14:00', /That time has passed/],
    ['Ends', '17:00', /has to end after it starts/],
  ])('refuses %s at %s', async (label, time, problem) => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);

    await type(label, time);

    expect(panel().getByText(problem)).toBeVisible();
    expect(panel().getByRole('button', { name: 'Save the time' })).toBeDisabled();
    await userEvent.click(panel().getByRole('button', { name: 'Discard' }));
    expect(panel().queryByText(problem)).not.toBeInTheDocument();
  });

  it('saves a time, a hard start, and takes them back', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);

    await type('Ends', '19:59');
    await userEvent.click(panel().getByRole('radio', { name: 'Hard start' }));
    await press('Save the time');

    expect(await panel().findByText(/Set Crates #13 Tapes from Omsk to 18:00–19:59/)).toBeVisible();
    expect(panel().getByText(/^Not sent yet/)).toBeVisible();
    await press('Undo');
    expect(await panel().findByText(/Undone: set Crates/)).toBeVisible();
    expect(panel().getByRole('textbox', { name: 'Ends' })).toHaveValue('20:00');
    expect(panel().getByRole('radio', { name: 'Soft start' })).toBeChecked();
    expect(panel().queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('changes places with a neighbour and with any other airing', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);

    expect(panel().getByText('This one airs 22:00–24:00, Club night 18:00–22:00.')).toBeVisible();
    await press('Move earlier');
    expect(await panel().findByText(/Swapped Crates .* and Echo unit/)).toBeVisible();
    expect(blocks('Traumprinz').join()).toContain('15:00–17:00 Crates');
    expect(panel().getByRole('button', { name: 'Move earlier' })).toBeDisabled();

    await choose('Swap with', /Club night/);
    expect(panel().getByText(/Those between them shift/)).toBeVisible();
    await press('Swap');
    await waitFor(() => {
      expect(blocks('Traumprinz').join()).toContain('22:00–24:00 Crates');
    });
    await press('Move earlier');
    await waitFor(() => {
      expect(blocks('Traumprinz').join()).not.toContain('22:00–24:00 Crates');
    });
    await press('Move later');
    await waitFor(() => {
      expect(blocks('Traumprinz').join()).toContain('22:00–24:00 Crates');
    });
  });

  it('changes places with a block that it is dropped on', async () => {
    renderApp('/');
    await loaded();
    const from = column('Traumprinz').getByRole('button', { name: CRATES });
    const to = column('Traumprinz').getByRole('button', { name: /^20:00–24:00 Club night/ });
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const dataTransfer = new DataTransfer();
    // Not in the test DOM; the library asks what is under the pointer.
    document.elementFromPoint = () => from;
    document.elementsFromPoint = () => [from];

    fireEvent.dragStart(from, { dataTransfer });
    await nextFrame();
    await waitFor(() => {
      expect(from).toHaveAttribute('data-drag', 'source');
    });
    fireEvent.dragEnter(to, { dataTransfer });
    fireEvent.dragOver(to, { dataTransfer });
    await nextFrame();
    await waitFor(() => {
      expect(to).toHaveAttribute('data-drag', 'over');
    });
    fireEvent.drop(to, { dataTransfer });

    expect(await screen.findByText(/Swapped Crates .* and Club night/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText(/Undone: swapped/)).toBeVisible();
    expect(blocks('Traumprinz').join()).toContain('18:00–20:00 Crates');
  });

  it('is deleted after a question, and brought back', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', /^15:00–18:00 Echo unit/);

    await press('Delete');
    await confirm('Cancel');
    await press('Delete');
    expect(screen.getByText(/Leaves 15:00–18:00 empty/)).toBeVisible();
    await confirm('Delete');
    await closed();

    expect(await screen.findByText('Traumprinz will not air.')).toBeVisible();
    expect(screen.getByText(/keeps the last complete version/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText(/Undone: deleted Echo unit/)).toBeVisible();
    expect(blocks('Traumprinz').join()).toContain('15:00–18:00 Echo unit, #19 Harbour lights');
  });

  it('gets another episode of the same length', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);

    await press('Replace');
    expect(await panel().findByText('In this slot now')).toBeVisible();
    await userEvent.click(panel().getByRole('button', { name: /^#13/ }));
    expect(panel().getByRole('button', { name: 'Replace' })).toBeDisabled();
    await choose('Programme', /Dub hours/);
    await userEvent.click(await panel().findByRole('button', { name: /^#8/ }));
    await press('Replace');

    expect(await panel().findByText(/Replaced Crates .* with Dub hours #8/)).toBeVisible();
    expect(panel().getByText('Sent to the radio')).toBeVisible();
    await press('Replace');
    expect(await panel().findByText(/This airing was changed by hand/)).toBeVisible();
    await press('Back');
    expect(panel().getByRole('button', { name: 'Delete' })).toBeVisible();
  });

  it('takes the changed episode again', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);

    await press('Update from the episode');

    expect(await panel().findByText(/Updated Crates .* from its episode/)).toBeVisible();
    expect(panel().queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(panel().queryByText(/The episode has changed/)).not.toBeInTheDocument();
  });

  it('tells how much noise the crossfades leave', async () => {
    const { channelRepository, queryClient } = renderApp('/');
    await loaded();
    const [channel] = await channelRepository.list();
    await channelRepository.update(
      channel!.id,
      { ...channel!, crossfadeSeconds: 10 },
      channel!.version,
    );
    await queryClient.invalidateQueries();

    await openAiring('Traumprinz', CRATES);
    expect(await panel().findByText(/Crossfades take 4:50: it lasts/)).toBeVisible();
    await press('Close');
    await closed();
    await openAiring('Traumprinz', /^15:00–18:00 Echo unit/);
    expect(await panel().findByText(/ends with 5:57 of noise/)).toBeVisible();
  });
});

describe('the tracks of an airing', () => {
  it('change for this airing only', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);
    await press('Change for this airing');
    const list = await panel().findByRole('list', { name: 'Tracklist' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(30);

    const [add] = await panel().findAllByRole('button', { name: /^Add/ });
    await userEvent.click(add!);
    expect(within(list).getAllByRole('listitem')).toHaveLength(31);
    await press('Discard changes');
    expect(within(list).getAllByRole('listitem')).toHaveLength(30);
    for (let index = 0; index < 3; index += 1) {
      await userEvent.click(within(list).getAllByRole('button', { name: /^Remove/ })[0]!);
    }
    expect(panel().getByText(/The day does not go on air like this/)).toBeVisible();
    await press('Save the tracks');

    expect(await panel().findByText(/Changed the tracks of Crates/)).toBeVisible();
    expect(panel().getByText('27 tracks')).toBeVisible();
    expect(panel().getByText(/^The day will not air: tracks more than 5/)).toBeVisible();
    await press('Undo');
    expect(await panel().findByText('30 tracks')).toBeVisible();
  });

  it('are asked about before they are dropped', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);
    await press('Change for this airing');
    const list = await panel().findByRole('list', { name: 'Tracklist' });
    await userEvent.click(within(list).getAllByRole('button', { name: /^Remove/ })[0]!);

    await press('Back');
    await confirm('Cancel');
    expect(within(list).getAllByRole('listitem')).toHaveLength(29);
    await press('Back');
    await confirm('Discard');
    expect(await panel().findByRole('list', { name: 'Tracks of this airing' })).toBeVisible();
    expect(panel().getByText('30 tracks')).toBeVisible();
  });

  it('that both editors changed are settled by the one who saves later', async () => {
    const { queryClient, dayRepository } = renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);
    await press('Change for this airing');
    const list = await panel().findByRole('list', { name: 'Tracklist' });
    await userEvent.click(within(list).getAllByRole('button', { name: /^Remove/ })[0]!);

    const day = (await dayRepository.getDate(TODAY)).channels[0]!.day!;
    const crates = day.airings.find(({ start }) => start === 1080)!;
    const { tracks } = await dayRepository.getAiring(day, crates.id);
    const keys = tracks.slice(0, 29).map(({ key }) => key);
    await dayRepository.replaceTracks(day, day.version, crates.id, keys);
    await queryClient.invalidateQueries();

    expect(await panel().findByText(/Someone else changed this/)).toBeVisible();
    expect(panel().getByRole('button', { name: 'Save the tracks' })).toBeDisabled();
    await press(/^Keep/);
    await press('Save the tracks');
    expect(await panel().findByText(/Changed the tracks of Crates/)).toBeVisible();
    expect(panel().getByText('29 tracks')).toBeVisible();
  });

  it('say why they could not be loaded', async () => {
    renderApp('/');
    let fail = true;
    server.use(
      http.get(`${TEST_API}/api/v1/channels/1/days/${TODAY}/airings/:id`, () =>
        fail ? HttpResponse.json({ title: 'Disk full', status: 500 }, { status: 500 }) : undefined,
      ),
    );
    await loaded();
    await userEvent.click(column('Traumprinz').getByRole('button', { name: CRATES }));

    expect(await panel().findByText('Could not load the tracks')).toBeVisible();
    fail = false;
    await press('Try again');
    expect(await panel().findByRole('list', { name: 'Tracks of this airing' })).toBeVisible();
  });
});

describe('a lock', () => {
  it('that arrives while the panel is open keeps what was typed', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', /^15:00–18:00 Echo unit/);
    await type('Ends', '17:30');

    moveClock('14:59:05');

    expect(
      await panel().findByText(/Too late to change.*What you typed is still here/),
    ).toBeVisible();
    expect(panel().getByRole('textbox', { name: 'Ends' })).toHaveValue('17:30');
    for (const name of ['Save the time', 'Swap', 'Delete', 'Replace', 'Change for this airing']) {
      expect(panel().getByRole('button', { name })).toBeDisabled();
    }
    await press('Close');
    await confirm('Discard');
    await closed();
  });

  it('does not let the page be left without a question', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);
    await type('Ends', '19:58');

    // The panel covers the page, but the browser can still navigate.
    const log = screen.getByRole('link', { name: 'Log', hidden: true });
    fireEvent.click(log);
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );
    fireEvent.click(log);
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Discard and leave',
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Log' })).toBeVisible();
  });

  it('that the server sees first is explained', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);
    server.use(
      http.post(`${TEST_API}/api/v1/channels/1/days/${TODAY}/airings/:id/swap`, () =>
        HttpResponse.json({ title: 'Locked', status: 409, code: 'airing_locked' }, { status: 409 }),
      ),
    );

    await press('Move later');
    expect(await panel().findByText(/Too late: this time has begun/)).toBeVisible();
  });

  it('leaves an airing on air only to look at', async () => {
    renderApp('/');
    await loaded();
    await openAiring('Traumprinz', /^13:00–15:00 Dub hours/);

    expect(panel().getByText('This airing is on now and can no longer be changed.')).toBeVisible();
    expect(panel().queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });
});

describe('two editors', () => {
  it('keep the typed time when the other one was faster', async () => {
    const view = renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);
    await type('Ends', '19:58');
    await theyDelete(view, 1200);

    await press('Save the time');
    expect(await panel().findByText(/Someone else changed this day/)).toBeVisible();
    expect(panel().getByRole('textbox', { name: 'Ends' })).toHaveValue('19:58');
    await waitFor(() => {
      expect(blocks('Traumprinz').join()).toContain('Fill 20:00–24:00');
    });
    await press('Save the time');
    expect(await panel().findByText(/Set Crates .* to 18:00–19:58/)).toBeVisible();
  });

  it('settle a time that both changed', async () => {
    const { dayRepository, queryClient } = renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);
    await type('Ends', '19:58');
    const day = (await dayRepository.getDate(TODAY)).channels[0]!.day!;
    const crates = day.airings.find(({ start }) => start === 1080)!;
    const slot = { start: 1080, end: 1190, startMode: 'soft' } as const;
    await dayRepository.changeSlot(day, day.version, crates.id, slot);
    await queryClient.invalidateQueries();

    expect(await panel().findByRole('button', { name: 'Reload and drop my edits' })).toBeVisible();
    await press(/^Keep/);
    expect(panel().getByRole('textbox', { name: 'Ends' })).toHaveValue('19:58');
    await press('Save the time');
    expect(await panel().findByText(/Set Crates .* to 18:00–19:58/)).toBeVisible();
  });

  it('learn that the airing is gone', async () => {
    const view = renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);
    await theyDelete(view, 1080);
    await view.queryClient.invalidateQueries();

    expect(await panel().findByText(/no longer in the day/)).toBeVisible();
    expect(panel().getByRole('button', { name: 'Replace' })).toBeDisabled();
  });

  it('cannot take back a change that is no longer the last one', async () => {
    const view = renderApp('/');
    await loaded();
    await openAiring('Traumprinz', CRATES);
    await press('Move later');
    expect(await panel().findByRole('button', { name: 'Undo' })).toBeVisible();
    await theyDelete(view, 900);
    await press('Undo');

    expect(await panel().findByText(/Not undone. Someone else changed this day/)).toBeVisible();
    await waitFor(() => {
      expect(panel().queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    });
  });
});

describe('rebuilding a day', () => {
  it('says what stays and what is lost', async () => {
    renderApp(`/?date=${TOMORROW}`);
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Change Traumprinz' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rebuild by the rules' }));

    expect(panel().getByText(/These stay/)).toBeVisible();
    expect(panel().getByText('13:00–15:00 Dub hours #9 Echo chamber')).toBeVisible();
    await userEvent.click(panel().getByRole('checkbox', { name: /Keep what was changed/ }));
    expect(panel().getByText(/These are lost/)).toBeVisible();
    await press('Rebuild');
    await closed();

    expect(await screen.findByText('Traumprinz: Rebuilt the day.')).toBeVisible();
    expect(blocks('Traumprinz').join()).not.toContain('Dub hours');
  });

  it('stays open when it fails', async () => {
    renderApp('/');
    server.use(
      http.post(`${TEST_API}/api/v1/channels/1/days/${TODAY}/rebuild`, () =>
        HttpResponse.json({ title: 'Disk full', status: 500 }, { status: 500 }),
      ),
    );
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Change Traumprinz' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rebuild by the rules' }));
    expect(panel().getByText(/What has begun or begins within a minute stays/)).toBeVisible();
    await press('Rebuild');

    expect(await panel().findByText('Disk full')).toBeVisible();
    await press('Cancel');
    await closed();
  });
});
