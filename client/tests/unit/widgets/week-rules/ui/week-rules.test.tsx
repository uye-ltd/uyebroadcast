import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppDependencies } from '@/app/composition/dependencies';
import { server } from '@tests/support';
import { MORNING, renderApp, TEST_API } from '@tests/support/app';

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
// Toasts are dialogs too, so the panel is found by its Close key.
const panel = () =>
  screen
    .getAllByRole('dialog')
    .find((dialog) => within(dialog).queryByRole('button', { name: 'Close' }) !== null)!;
const loaded = () => screen.findByRole('list', { name: 'Monday, windows and empty time' });
const blocks = (day: string) =>
  within(screen.getByRole('list', { name: `${day}, windows and empty time` }))
    .getAllByRole('button')
    .map((item) => item.getAttribute('aria-label'));
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
  });

async function add(programme: RegExp) {
  await userEvent.click(within(panel()).getByRole('combobox', { name: 'Add a programme' }));
  await userEvent.click(await screen.findByRole('option', { name: programme }));
}

async function start(time: string) {
  const field = within(panel()).getByRole('textbox', { name: 'Starts, UTC' });
  await userEvent.clear(field);
  await userEvent.type(field, time);
  await userEvent.tab();
}

async function second({ programmeRepository }: AppDependencies) {
  await programmeRepository.create({
    title: 'Drift',
    slug: 'drift',
    description: '',
    color: '#6b9efd',
    coverId: null,
    durationMinutes: 60,
    startMode: 'soft',
  });
}

const MORNING_BLOCK = /06:00–07:00: Утренняя гимнастика/;

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('rules of a week', () => {
  it('shows the empty hours of every day and the troubled programmes', async () => {
    renderApp('/rules');
    await loaded();

    expect(screen.getByRole('heading', { name: /7 of 7 days will not air/ })).toBeVisible();
    expect(button('Fill 02:30–06:00, every day')).toBeVisible();
    expect(screen.getByText(/has no ready episodes/)).toBeVisible();
    expect(blocks('Monday')).toContain('Fill Monday 07:00–24:00, empty');
  });

  it('fills a gap with two programmes in shares on several days', async () => {
    // A Monday: the built days are today and tomorrow, which both use the changed rules.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-28T12:00:00Z') });
    const view = renderApp('/rules?channel=2');
    await second(view);
    await loaded();

    await press('Fill 00:00–24:00, every day');
    await add(/Утренняя гимнастика/);
    await add(/Drift/);
    const [first, other] = within(panel()).getAllByRole('textbox', { name: 'Share' });
    await userEvent.clear(first!);
    await userEvent.type(first!, '70');
    await userEvent.tab();
    expect(within(panel()).getByText(/20% too many/)).toBeVisible();
    expect(within(panel()).getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.clear(other!);
    await userEvent.type(other!, '30');
    await userEvent.tab();
    await userEvent.click(within(panel()).getByRole('button', { name: 'Only Monday' }));
    await userEvent.click(within(panel()).getByRole('checkbox', { name: 'Tue' }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Save' }));

    await closed();
    expect(await screen.findByText(/rebuild them to use the new rules/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open Mon 28 Dec' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open Tue 29 Dec' })).toHaveAttribute(
      'href',
      '/?date=2026-12-29&channel=2',
    );
    expect(blocks('Tuesday')[0]).toMatch(/00:00–01:00: Утренняя гимнастика 70%, Drift 30%/);
    expect(blocks('Wednesday')).toHaveLength(1);
  });

  it.each([
    ['no day is built', () => HttpResponse.json({ items: [] }), /No day has been built/],
    [
      'the built days are unknown',
      () => HttpResponse.json({ title: 'Disk full', status: 500 }, { status: 500 }),
      /do not change by themselves\.$/,
    ],
  ])('says what a change means when %s', async (_name, answer, text) => {
    renderApp('/rules?channel=2');
    server.use(http.get(`${TEST_API}/api/v1/days`, answer));
    await loaded();
    await press('Fill 00:00–24:00, every day');
    await add(/Утренняя гимнастика/);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Save' }));

    await closed();
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('refuses an overlap and a window that crosses midnight', async () => {
    renderApp('/rules');
    await loaded();

    await press('Add window');
    await add(/Утренняя гимнастика/);
    await start('0600');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Every day' }));
    expect(within(panel()).getByText(/already has this window/)).toBeVisible();
    await start('06:30');
    expect(within(panel()).getByText(/Overlaps 06:00–07:00 on Mon/)).toBeVisible();
    await start('23:30');
    expect(within(panel()).getByText(/would end after 24:00/)).toBeVisible();
    for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
      await userEvent.click(within(panel()).getByRole('checkbox', { name: day }));
    }
    expect(within(panel()).getByText(/Tick at least one day/)).toBeVisible();
  });

  it('duplicates a window and repeats it up to the end of the day', async () => {
    renderApp('/rules');
    await loaded();

    await userEvent.click(screen.getAllByRole('button', { name: MORNING_BLOCK })[0]!);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Add once more' }));
    await closed();
    expect(blocks('Sunday')).toContain('Fill Sunday 08:00–24:00, empty');

    await userEvent.click(screen.getAllByRole('button', { name: /07:00–08:00/ })[0]!);
    await userEvent.click(
      within(panel()).getByRole('button', { name: 'Repeat until the next window' }),
    );
    await closed();
    expect(blocks('Monday').at(-1)).toMatch(/23:00–24:00/);
  });

  it('deletes a window from the ticked days', async () => {
    renderApp('/rules');
    await loaded();

    await userEvent.click(screen.getAllByRole('button', { name: MORNING_BLOCK })[0]!);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Only Monday' }));
    await userEvent.click(within(panel()).getByRole('button', { name: 'Delete' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );

    await closed();
    expect(blocks('Monday')).toContain('Fill Monday 02:30–24:00, empty');
    expect(blocks('Tuesday').join()).toContain('06:00–07:00');
  });

  it('reports the days that could not be saved and saves them on the next try', async () => {
    renderApp('/rules');
    let fail = true;
    server.use(
      http.put(`${TEST_API}/api/v1/channels/1/weekdays/2`, () =>
        fail ? HttpResponse.json({ title: 'Disk full', status: 500 }, { status: 500 }) : undefined,
      ),
    );
    await loaded();
    await userEvent.click(screen.getAllByRole('button', { name: MORNING_BLOCK })[0]!);
    await start('08:00');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/Not saved for Wed: Disk full/)).toBeVisible();
    expect(screen.getByText(/Saved for Mon, Tue, Thu, Fri, Sat, Sun/)).toBeVisible();
    fail = false;
    await userEvent.click(within(panel()).getByRole('button', { name: 'Save' }));

    await closed();
    expect(blocks('Wednesday').join()).toContain('08:00–09:00');
  });

  it('adds the window again only on the days that failed', async () => {
    renderApp('/rules');
    let fail = true;
    server.use(
      http.put(`${TEST_API}/api/v1/channels/1/weekdays/2`, () =>
        fail ? HttpResponse.json({ title: 'Disk full', status: 500 }, { status: 500 }) : undefined,
      ),
    );
    await loaded();
    await userEvent.click(screen.getAllByRole('button', { name: MORNING_BLOCK })[0]!);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Add once more' }));

    expect(await screen.findByText(/Not saved for Wed: Disk full/)).toBeVisible();
    expect(within(panel()).getByRole('checkbox', { name: 'Mon' })).not.toBeChecked();
    fail = false;
    await userEvent.click(within(panel()).getByRole('button', { name: 'Add once more' }));

    await closed();
    expect(blocks('Wednesday')).toContain('Fill Wednesday 08:00–24:00, empty');
    expect(blocks('Monday')).toContain('Fill Monday 08:00–24:00, empty');
  });

  it('shows a conflict when the week changed meanwhile', async () => {
    const { rulesRepository } = renderApp('/rules');
    await loaded();
    await userEvent.click(screen.getAllByRole('button', { name: MORNING_BLOCK })[0]!);
    await start('08:00');
    const { weekdays } = await rulesRepository.get(1, '2026-01-01');
    await rulesRepository.saveDay(1, 0, weekdays[0]!.version, weekdays[0]!.windows);

    await userEvent.click(within(panel()).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Someone else changed this/)).toBeVisible();
    await press('Reload and drop my edits');
    await closed();
  });

  it('asks before closing a changed window', async () => {
    renderApp('/rules');
    await loaded();
    await press('Add window');
    await add(/Утренняя гимнастика/);
    await userEvent.click(within(panel()).getByRole('button', { name: /^Remove/ }));
    await add(/Утренняя гимнастика/);

    await userEvent.click(within(panel()).getByRole('button', { name: 'Cancel' }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Discard' }),
    );
    await closed();
    expect(blocks('Monday')).toContain('Fill Monday 02:30–06:00, empty');
  });

  it('copies a day to other days', async () => {
    renderApp('/rules?channel=2');
    await loaded();
    await press('Add window');
    await add(/Утренняя гимнастика/);
    await userEvent.click(within(panel()).getByRole('button', { name: 'Save' }));
    await closed();

    await press('Copy Monday to other days');
    await press('All other days');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Copy' }));

    await closed();
    expect(blocks('Sunday')[0]).toMatch(/00:00–01:00/);
  });

  it('warns what a copy replaces and copies nothing over a newer week', async () => {
    const { rulesRepository } = renderApp('/rules');
    await loaded();
    await press('Copy Monday to other days');
    await userEvent.click(within(panel()).getByRole('checkbox', { name: 'Tuesday' }));
    await userEvent.click(within(panel()).getByRole('checkbox', { name: 'Wednesday' }));
    await userEvent.click(within(panel()).getByRole('checkbox', { name: 'Wednesday' }));
    expect(within(panel()).getByText('Replaces the windows of Tuesday.')).toBeVisible();
    const { weekdays } = await rulesRepository.get(1, '2026-01-01');
    await rulesRepository.saveDay(1, 1, weekdays[1]!.version, []);

    await userEvent.click(within(panel()).getByRole('button', { name: 'Copy' }));

    expect(await screen.findByText(/Someone else changed the week/)).toBeVisible();
    await userEvent.click(within(panel()).getByRole('button', { name: 'Close' }));
    await closed();
  });

  it('keeps the copy dialog open on a failure, and closes it with Escape', async () => {
    renderApp('/rules');
    server.use(
      http.post(`${TEST_API}/api/v1/channels/1/weekdays/0/copy`, () =>
        HttpResponse.json({ title: 'Disk full', status: 500 }, { status: 500 }),
      ),
    );
    await loaded();
    await press('Copy Monday to other days');
    await press('All other days');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Copy' }));

    expect(await screen.findByText(/Nothing was copied. Disk full/)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await closed();
  });

  it('asks for a channel, lists many, and names archived programmes', async () => {
    const view = renderApp('/channels');
    await screen.findByRole('list', { name: 'Channels' });
    for (const title of ['Three', 'Four', 'Five']) {
      await view.channelRepository.create({
        title,
        slug: '',
        color: 'blue',
        crossfadeSeconds: 0,
        tags: [],
        sortOrder: 9,
      });
    }
    await view.programmeRepository.setArchived(MORNING, true);
    await userEvent.click(screen.getByRole('link', { name: 'Rules' }));
    await loaded();

    expect(screen.getByText(/Утренняя гимнастика is archived/)).toBeVisible();
    await userEvent.click(screen.getByRole('combobox', { name: 'Channel' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Five' }));
    expect(
      await screen.findByRole('button', { name: 'Fill 00:00–24:00, every day' }),
    ).toBeVisible();
  });

  it('says so when there is no channel', async () => {
    renderApp('/rules');
    server.use(http.get(`${TEST_API}/api/v1/channels`, () => HttpResponse.json({ items: [] })));

    expect(await screen.findByText('No channels yet')).toBeVisible();
  });

  it('asks before leaving the screen with a changed window', async () => {
    renderApp('/rules');
    await loaded();
    await press('Add window');
    await add(/Утренняя гимнастика/);

    // The panel covers the page, but the browser can still navigate.
    fireEvent.click(screen.getByRole('link', { name: 'Log', hidden: true }));
    const question = await screen.findByRole('alertdialog');
    await userEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('link', { name: 'Log', hidden: true }));
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Discard and leave',
      }),
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Log' })).toBeVisible();
  });

  it('reports a special date that is there already, and one that changed before deletion', async () => {
    const { rulesRepository } = renderApp('/rules?view=dates');
    expect(await screen.findByText('No special dates ahead')).toBeVisible();
    await rulesRepository.createDate(1, '2999-12-31');
    await userEvent.type(screen.getByLabelText('Date'), '2999-12-31');
    await press('Add special date');
    expect(await screen.findByText(/already has special rules/)).toBeVisible();

    await rulesRepository.saveDay(1, '2999-12-31', 1, []);
    await press('Delete special date');
    await press('Delete');

    expect(await screen.findAllByText(/Someone else changed this date/)).not.toHaveLength(0);
  });

  it('keeps a special date: a copy of its weekday, edited on its own, and deleted', async () => {
    renderApp('/rules');
    await loaded();
    await userEvent.click(screen.getByRole('radio', { name: 'Special dates (0)' }));
    expect(await screen.findByText('No special dates ahead')).toBeVisible();
    expect(button('Add window')).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Date'), '2999-12-31');
    await press('Add special date');
    const list = await screen.findByRole('list', {
      name: 'Tue, 31 Dec 2999, windows and empty time',
    });
    expect(within(list).getAllByRole('button', { name: MORNING_BLOCK })).toHaveLength(1);

    await userEvent.click(within(list).getByRole('button', { name: MORNING_BLOCK }));
    await start('09:00');
    await userEvent.click(within(panel()).getByRole('button', { name: 'Save' }));
    await closed();
    expect(screen.getByRole('button', { name: /09:00–10:00/ })).toBeVisible();

    await press('Delete special date');
    await press('Delete');
    expect(await screen.findByText('No special dates ahead')).toBeVisible();
  });

  it('switches the channel and the scale', async () => {
    renderApp('/rules');
    await loaded();

    await userEvent.click(screen.getByRole('radio', { name: 'Yurets' }));
    expect(
      await screen.findByRole('button', { name: 'Fill 00:00–24:00, every day' }),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: 'Detailed' }));
    expect(screen.getByRole('radio', { name: 'Detailed' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Fri' }));
    expect(screen.getByRole('radio', { name: 'Fri' })).toBeChecked();
  });

  it('offers to retry when the rules cannot be read', async () => {
    let fail = true;
    renderApp('/rules');
    server.use(
      http.get(`${TEST_API}/api/v1/channels/1/rules`, () =>
        fail ? HttpResponse.json({ title: 'Broken', status: 500 }, { status: 500 }) : undefined,
      ),
    );
    expect(await screen.findByText('Could not load the rules')).toBeVisible();
    fail = false;
    await press('Try again');
    expect(await loaded()).toBeVisible();
  });
});
