import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '@tests/support';
import { renderApp, TEST_API } from '@tests/support/app';
import {
  blocks,
  choose,
  closed,
  column,
  loaded,
  panel,
  press,
  setClock,
  TODAY,
  TOMORROW,
  type,
  YESTERDAY,
} from '@tests/support/schedule';

const failure = () => HttpResponse.json({ title: 'Disk full', status: 500 }, { status: 500 });

beforeEach(() => {
  sessionStorage.clear();
  setClock('14:20:10');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a day of every channel', () => {
  it('opens on today with what is on now, what is next, and the state of each channel', async () => {
    renderApp('/');
    await loaded();

    expect(screen.getByRole('heading', { level: 1, name: 'Friday 25 December' })).toBeVisible();
    const first = within(screen.getByRole('region', { name: 'Traumprinz' }));
    expect(first.getByText('Ready and sent')).toBeVisible();
    expect(first.getByText('Now Dub hours until 15:00')).toBeVisible();
    expect(first.getByText('Next 15:00 Echo unit')).toBeVisible();
    expect(blocks('Traumprinz')).toEqual(
      expect.arrayContaining([
        '12:15–13:00 Harbour, #5 Yurets, over',
        '13:00–15:00 Dub hours, #9 Echo chamber, on now, changed by hand',
        '15:00–18:00 Echo unit, #19 Harbour lights',
        '18:00–20:00 Crates, #13 Tapes from Omsk, the episode has changed since',
      ]),
    );
    expect(await screen.findByText('Tomorrow is not ready.')).toBeVisible();
  });

  it('marks what begins within a minute as too late to change', async () => {
    setClock('14:59:20');
    renderApp('/');
    await loaded();

    expect(blocks('Traumprinz')).toContain(
      '15:00–18:00 Echo unit, #19 Harbour lights, too late to change',
    );
    expect(screen.getAllByText('Locked')).toHaveLength(2);
  });

  it('sends a day whose holes have passed', async () => {
    renderApp('/');
    await loaded();
    expect(screen.getByText(/^Yurets: ready, but not sent/)).toBeVisible();
    expect(screen.getByText('Planned now')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Send to the radio' }));

    await waitFor(() => {
      expect(screen.getAllByText('Ready and sent')).toHaveLength(2);
    });
    expect(screen.queryByText(/ready, but not sent/)).not.toBeInTheDocument();
  });

  it('says why sending failed', async () => {
    renderApp('/');
    server.use(http.post(`${TEST_API}/api/v1/days/send`, failure));
    await loaded();

    await userEvent.click(screen.getByRole('button', { name: 'Send to the radio' }));
    expect(await screen.findByText(/Not sent: Disk full/)).toBeVisible();
  });

  it('goes from day to day', async () => {
    renderApp('/');
    await loaded();

    await userEvent.click(screen.getByRole('button', { name: 'Open tomorrow' }));
    expect(await screen.findByRole('heading', { name: 'Saturday 26 December' })).toBeVisible();
    expect(screen.queryByText('Tomorrow is not ready.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    await userEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByRole('heading', { name: 'Thursday 24 December' })).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: 'Today' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next day' }));
    expect(await screen.findByRole('radio', { name: 'Tomorrow' })).toBeChecked();
    const field = screen.getByLabelText('Date');
    await userEvent.clear(field);
    await userEvent.type(field, '2026-12-28');
    expect(await screen.findByRole('heading', { name: 'Monday 28 December' })).toBeVisible();
  });

  it('shows a past day without any way to change it', async () => {
    renderApp(`/?date=${YESTERDAY}`);
    await loaded();

    expect(screen.getAllByText('Over')).toHaveLength(2);
    expect(column('Yurets').getByRole('img', { name: /03:00–06:00, empty/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Change Yurets' })).not.toBeInTheDocument();
    await userEvent.click(column('Traumprinz').getByRole('button', { name: /^15:00/ }));
    expect(await screen.findByText('This airing is over.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('builds a day that does not exist', async () => {
    renderApp('/?date=2026-12-28');
    await screen.findAllByText('Not built');

    const [build] = screen.getAllByRole('button', { name: 'Build the day' });
    await userEvent.click(build!);

    expect(await screen.findByText('Traumprinz will not air.')).toBeVisible();
    expect(blocks('Traumprinz')).toContain('Fill 07:00–24:00, empty, no window in the rules');
  });

  it('says why a day cannot be built', async () => {
    renderApp('/?date=2026-12-28');
    server.use(http.post(`${TEST_API}/api/v1/channels/1/days/2026-12-28`, failure));
    await screen.findAllByText('Not built');
    await userEvent.click(screen.getAllByRole('button', { name: 'Build the day' })[0]!);

    expect(await screen.findByText('Disk full')).toBeVisible();
  });

  it.each([
    ['2027-01-20', 'Too far ahead. This day can be built from Wed 6 Jan.'],
    ['2026-01-20', 'No day was built for this date.'],
  ])('explains why there is nothing on %s', async (date, text) => {
    renderApp(`/?date=${date}`);

    expect(await screen.findAllByText(text)).toHaveLength(2);
  });

  it('changes how many hours fit', async () => {
    renderApp('/');
    await loaded();

    const less = screen.getByRole('button', { name: 'Show more hours' });
    await userEvent.click(less);
    expect(less).toBeDisabled();
    const more = screen.getByRole('button', { name: 'Show more detail' });
    await userEvent.click(more);
    await userEvent.click(more);
    expect(more).toBeDisabled();
  });

  it('chooses the channel of a narrow screen and keeps it with the date', async () => {
    renderApp(`/?date=${TOMORROW}`);
    await loaded();

    await userEvent.click(screen.getByRole('radio', { name: 'Yurets' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Today' }));
    await screen.findByRole('heading', { name: 'Friday 25 December' });
    expect(await screen.findByRole('radio', { name: 'Yurets' })).toBeChecked();
  });

  it('offers a retry when the day cannot be loaded, and warns when it gets old', async () => {
    let fail = true;
    const { queryClient } = renderApp('/');
    server.use(http.get(`${TEST_API}/api/v1/days/${TODAY}`, () => (fail ? failure() : undefined)));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the day');
    fail = false;
    await userEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);
    await loaded();
    fail = true;
    await queryClient.invalidateQueries();
    expect(await screen.findByText(/What you see may be out of date/)).toBeVisible();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByText(/out of date/)).not.toBeInTheDocument();
    });
  });

  it('says what the radio does on a channel without a day', async () => {
    setClock('23:59:55');
    const { dayRepository } = renderApp('/?date=2026-12-27');
    await dayRepository.build({ channelId: 1, date: '2026-12-27' });
    await screen.findByRole('heading', { name: 'Sunday 27 December' });
    vi.setSystemTime(Date.parse('2026-12-27T04:00:00Z'));

    expect(await screen.findByText('The radio plays its rotation')).toBeVisible();
    expect(await screen.findByText('Nothing planned now')).toBeVisible();
  });

  it('follows the clock to the next day', async () => {
    setClock('23:59:55');
    renderApp('/');
    await screen.findByRole('heading', { name: 'Friday 25 December' });

    vi.setSystemTime(Date.parse(`${TOMORROW}T00:00:01Z`));
    expect(await screen.findByRole('heading', { name: 'Saturday 26 December' })).toBeVisible();
  });

  it('says when tomorrow cannot be checked', async () => {
    renderApp('/');
    server.use(http.get(`${TEST_API}/api/v1/days/${TOMORROW}`, failure));
    await loaded();

    expect(await screen.findByText(/Could not check whether tomorrow is ready/)).toBeVisible();
  });

  it('says so when there is no channel', async () => {
    renderApp('/');
    server.use(
      http.get(`${TEST_API}/api/v1/days/:date`, ({ params }) =>
        HttpResponse.json({ date: params['date'], now: `${TODAY}T14:20:10Z`, channels: [] }),
      ),
    );

    expect(await screen.findByText('No channels yet')).toBeVisible();
  });
});

describe('holes', () => {
  it('fills the holes and fixes the airing that keep tomorrow off the air', async () => {
    renderApp(`/?date=${TOMORROW}`);
    await loaded();
    expect(screen.getByText('Yurets will not air.')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Fill 10:00–11:00' }));
    await userEvent.click(await screen.findByRole('button', { name: /^#4/ }));
    await press('Add');
    await closed();
    expect(await screen.findByText(/Yurets: Added Tape loops #4 .* at 10:00/)).toBeVisible();
    expect(screen.getByText('Not sent yet: the day is not ready')).toBeVisible();

    await userEvent.click(column('Yurets').getByRole('button', { name: /^Fill 17:30–19:00/ }));
    await userEvent.click(await screen.findByRole('button', { name: /^#5/ }));
    await press('Add');
    await closed();

    await userEvent.click(screen.getByRole('button', { name: 'Fix 14:30 Утренний эфир' }));
    await screen.findByText('The day will not air: tracks more than 5 minutes short.');
    await press('Replace');

    await userEvent.click(await screen.findByRole('button', { name: /^#41/ }));
    await press('Replace');
    expect(await panel().findByText('Sent to the radio')).toBeVisible();
    await press('Close');
    await closed();

    expect(screen.queryByText('Yurets will not air.')).not.toBeInTheDocument();
    expect(await screen.findByText('Tomorrow is ready on every channel')).toBeVisible();
  });

  it('takes the place of other airings after saying which', async () => {
    renderApp(`/?date=${TOMORROW}`);
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Fill 10:00–11:00' }));
    await choose('Programme', /Crates/);
    await userEvent.click(await screen.findByRole('button', { name: /^#12/ }));

    expect(screen.getByText('11:00–12:30 Residents #4 Random selection')).toBeVisible();
    expect(screen.getByText(/Leaves 12:00–12:30 empty/)).toBeVisible();
    await press('Add and delete 1');
    await closed();

    expect(blocks('Yurets')).toEqual(
      expect.arrayContaining([
        '10:00–12:00 Crates, #12 Riga market, changed by hand',
        'Fill 12:00–12:30, empty, left empty by an edit',
      ]),
    );
    // Others were deleted for it, so one request cannot take it back.
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('adds an airing from the menu of a full day, not before what is on now', async () => {
    renderApp('/');
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Change Traumprinz' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Add an airing' }));

    expect(await screen.findByText(/What is on the air now is in the way/)).toBeVisible();
    await press('Cancel');
    await closed();
  });

  it('keeps the chosen episode when it cannot be added', async () => {
    const { dayRepository } = renderApp(`/?date=${TOMORROW}`);
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Fill 10:00–11:00' }));
    await userEvent.click(await screen.findByRole('button', { name: /^#4/ }));
    const theirs = await dayRepository.getDate(TOMORROW);
    const day = theirs.channels[1]!.day!;
    await dayRepository.remove(day, day.version, day.airings[0]!.id);

    await press('Add');
    expect(await screen.findByText(/Someone else changed this day/)).toBeVisible();
    expect(screen.getByRole('button', { name: /^#4/ })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /^00:00–04:00/ })).not.toBeInTheDocument();
    });
    await press('Add');
    await closed();
  });

  it('takes typed times for a new airing, whatever the length of the programme', async () => {
    renderApp(`/?date=${TOMORROW}`);
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Fill 17:30–19:00' }));
    await type('Starts, UTC', '17:40');
    await type('Ends', '19:00');
    await type('Starts, UTC', '17:30');
    await type('Ends', '19:20');

    expect(screen.getByText('19:00–22:00 Lost house #6 Planet uterus')).toBeVisible();
    expect(await screen.findAllByText(/too short: the day would not go on air/)).not.toHaveLength(
      0,
    );
    await type('Ends', '19:00');
    await userEvent.keyboard('{Escape}');
    await closed();
  });

  it('says when a programme has no ready episodes', async () => {
    renderApp(`/?date=${TOMORROW}`);
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Fill 10:00–11:00' }));
    await choose('Programme', /Долгая ночная прогулка/);

    expect(await screen.findByText(/This programme has no ready episodes/)).toBeVisible();
    expect(panel().getByRole('button', { name: /^Add/ })).toBeDisabled();
  });

  it('offers a retry when the episodes cannot be loaded', async () => {
    let fail = true;
    renderApp(`/?date=${TOMORROW}`);
    server.use(http.get(`${TEST_API}/api/v1/episodes`, () => (fail ? failure() : undefined)));
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Fill 10:00–11:00' }));

    expect(await screen.findByText('Could not load the episodes')).toBeVisible();
    fail = false;
    await press('Try again');
    expect(await screen.findByRole('list', { name: 'Ready episodes' })).toBeVisible();
  });
});
