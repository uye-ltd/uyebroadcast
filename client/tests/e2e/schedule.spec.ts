import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';

const TOMORROW = '/?date=2026-12-26';

async function violations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    // Invisible stops with which Base UI passes the focus on around a popup; they never keep it.
    .exclude('[data-base-ui-focus-guard]')
    .analyze();
  return results.violations;
}

/** Height is time, so an airing of 15 minutes is a full target only at the largest scale. */
const zoomIn = (page: Page) => page.getByRole('button', { name: 'Show more detail' }).click();

const channel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const airing = (page: Page, name: RegExp) =>
  channel(page, 'Traumprinz').getByRole('button', { name });

test.beforeEach(async ({ page }) => {
  // The mock days are around the date of the page.
  await page.clock.install({ time: new Date('2026-12-25T14:20:10Z') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('fills the holes of tomorrow until the day is ready', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Tomorrow is not ready.')).toBeVisible();
  await page.getByRole('button', { name: 'Open tomorrow' }).click();
  await expect(channel(page, 'Yurets').getByText('Will not air', { exact: true })).toBeVisible();

  for (const [hole, episode] of [
    ['Fill 10:00–11:00', /^#4 Magnetofon/],
    ['Fill 17:30–19:00', /^#5 Closing set/],
  ] as const) {
    await page.getByRole('button', { name: hole, exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'New airing' });
    await panel.getByRole('button', { name: episode }).click();
    await panel.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(panel).toBeHidden();
    await expect(page.getByText('Not sent yet: the day is not ready')).toBeVisible();
  }
  await page.getByRole('button', { name: /^Fix 14:30/ }).click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('button', { name: 'Replace' }).click();
  await panel.getByRole('button', { name: /^#41/ }).click();
  await panel.getByRole('button', { name: 'Replace' }).click();
  await expect(panel.getByText('Sent to the radio')).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(channel(page, 'Yurets').getByText('Ready and sent')).toBeVisible();
  await expect(page.getByText('Tomorrow is ready on every channel')).toBeVisible();
});

test('replaces an episode and takes a swap back from the keyboard', async ({ page }) => {
  await page.goto('/');
  await airing(page, /^18:00–20:00 Crates/).press('Enter');
  const panel = page.getByRole('dialog');
  await panel.getByRole('button', { name: 'Replace' }).press('Enter');
  await panel.getByRole('button', { name: /^#12 Riga market/ }).press('Enter');
  await panel.getByRole('button', { name: 'Replace' }).press('Enter');
  await expect(
    panel.getByText(/^Traumprinz: Replaced Crates #13 .* with Crates #12/),
  ).toBeVisible();

  await panel.getByRole('button', { name: 'Move earlier' }).press('Enter');
  await expect(panel.getByText(/^Traumprinz: Swapped/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(airing(page, /^15:00–17:00 Crates, #12/)).toBeFocused();
  await page.getByRole('button', { name: 'Undo' }).press('Enter');
  await expect(airing(page, /^18:00–20:00 Crates, #12/)).toBeVisible();
});

test('changes the places of two airings by dragging', async ({ page }) => {
  await page.goto('/');
  await airing(page, /^15:00–18:00 Echo unit/).dragTo(airing(page, /^18:00–20:00 Crates/), {
    targetPosition: { x: 80, y: 30 },
  });

  await expect(airing(page, /^17:00–20:00 Echo unit/)).toBeVisible();
  await expect(page.getByText(/^Traumprinz: Swapped/)).toBeVisible();
});

test('locks an airing a minute before it starts and keeps what was typed', async ({ page }) => {
  await page.goto('/');
  await airing(page, /^15:00–18:00 Echo unit/).click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('textbox', { name: 'Ends' }).fill('17:30');
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('button', { name: 'Save the time' })).toBeEnabled();

  await page.clock.setSystemTime(new Date('2026-12-25T14:59:10Z'));
  await page.clock.runFor(2000);

  await expect(panel.getByText(/^Too late to change/)).toBeVisible();
  await expect(panel.getByRole('textbox', { name: 'Ends' })).toHaveValue('17:30');
  await expect(panel.getByRole('button', { name: 'Save the time' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Close' }).last().click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
  await expect(airing(page, /^15:00–18:00 Echo unit.*too late to change/)).toBeVisible();
});

test('opens today at now and keeps the ruler and the names in sight', async ({ page }) => {
  await page.goto('/');
  await expect(airing(page, /^13:00–15:00 Dub hours/)).toBeInViewport();
  const grid = page.getByRole('region', { name: 'Day by channels' });
  await grid.evaluate((box) => {
    box.scrollTo(200, 1000);
  });
  await expect(page.getByRole('heading', { level: 2, name: 'Yurets' })).toBeInViewport();
});

for (const width of [1440, 390]) {
  test(`has no detectable accessibility violations at ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(TOMORROW);
    await expect(airing(page, /^18:00–20:00 Crates/)).toBeAttached();
    await zoomIn(page);
    expect(await violations(page)).toEqual([]);

    await airing(page, /^18:00–20:00 Crates/).click();
    const panel = page.getByRole('dialog');
    await expect(panel.getByRole('list', { name: 'Tracks of this airing' })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await panel.getByRole('button', { name: 'Replace' }).click();
    await expect(panel.getByRole('list', { name: 'Ready episodes' })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await panel.getByRole('button', { name: 'Back' }).click();
    await panel.getByRole('button', { name: 'Change for this airing' }).click();
    await expect(panel.getByRole('list', { name: 'Tracklist' })).toBeVisible();
    expect(await violations(page)).toEqual([]);

    // Past, on air, and coming airings beside each other.
    await page.goto('/');
    await expect(airing(page, /^13:00–15:00 Dub hours/)).toBeVisible();
    await zoomIn(page);
    expect(await violations(page)).toEqual([]);
    await page.goto('/?date=2026-12-28');
    await expect(page.getByRole('button', { name: 'Build the day' }).first()).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}
