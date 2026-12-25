import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

export const YESTERDAY = '2026-12-24';
export const TODAY = '2026-12-25';
export const TOMORROW = '2026-12-26';

/** Stops the date, so that the seeded days are around `TODAY`; timers stay real. */
export const setClock = (time: string): void => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(`${TODAY}T${time}Z`) });
};

/** Moves the clock; the screen notices within a second. */
export const moveClock = (time: string): void => {
  vi.setSystemTime(Date.parse(`${TODAY}T${time}Z`));
};

export const column = (title: string) =>
  // An open panel hides the grid from screen readers.
  within(screen.getByRole('list', { name: `${title}, airings and holes`, hidden: true }));

/** The blocks of a channel in order, as screen readers name them. */
export const blocks = (title: string): readonly string[] =>
  column(title)
    .getAllByRole('button', { hidden: true })
    .map((block) => block.getAttribute('aria-label') ?? '');

export const loaded = () => screen.findByRole('list', { name: 'Traumprinz, airings and holes' });

// Toasts are dialogs too, so the panel is found by its Close key.
export const panel = () => {
  const dialog = screen
    .getAllByRole('dialog')
    .find((item) => within(item).queryAllByRole('button', { name: 'Close' }).length > 0);
  if (dialog === undefined) {
    throw new Error('No panel is open');
  }
  return within(dialog);
};

/** Presses a key of the panel; the first one, since the cross is called Close too. */
export async function press(name: string | RegExp): Promise<void> {
  const [key] = panel().getAllByRole('button', { name });
  if (key !== undefined) {
    await userEvent.click(key);
  }
}

export const confirm = (name: string) =>
  userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name }));

export const closed = () =>
  waitFor(() => {
    if (screen.queryByRole('dialog') !== null) {
      throw new Error('The panel is still open');
    }
  });

/** Opens an airing by the start of its name. */
export async function openAiring(title: string, name: RegExp): Promise<void> {
  await userEvent.click(column(title).getByRole('button', { name }));
  await screen.findByRole('list', { name: 'Tracks of this airing' });
}

export async function type(label: string, time: string): Promise<void> {
  const field = panel().getByRole('textbox', { name: label });
  await userEvent.clear(field);
  await userEvent.type(field, time);
  await userEvent.tab();
}

export async function choose(label: string, option: RegExp): Promise<void> {
  await userEvent.click(panel().getByRole('combobox', { name: label }));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}
