import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';

async function violations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .exclude('[data-base-ui-focus-guard]')
    .analyze();
  return results.violations;
}

const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.beforeEach(async ({ page }) => {
  // The mock days are around the date of the page.
  await page.clock.install({ time: new Date('2026-12-25T14:20:10Z') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('finds a past day in the archive from the keyboard', async ({ page }) => {
  await page.goto('/archive');
  await page
    .getByRole('link', { name: /^Thursday 24 December: Traumprinz complete/ })
    .press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Thursday 24 December' })).toBeVisible();
});

test('goes from a play of the log to its airing and to every play of a track', async ({ page }) => {
  await page.goto('/log?channel=1');
  const today = page.getByRole('region', { name: 'Friday 25 December' });
  await today
    .getByRole('link', { name: /^Dub hours/ })
    .first()
    .press('Enter');
  const panel = page.getByRole('dialog', { name: 'Dub hours' });
  await expect(panel.getByRole('list', { name: 'Tracks that were on air' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  await page.goBack();
  await today
    .getByRole('link', { name: /every play of it$/ })
    .first()
    .press('Enter');
  await expect(page.getByText(/^Only the plays of/)).toBeVisible();
});

for (const width of [1440, 390]) {
  test(`has no accessibility violations in the archive and the log at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/archive');
    await expect(page.getByRole('region', { name: 'December 2026' })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await fits(page)).toBe(true);

    await page.goto('/log?channel=2&since=2026-12-24&until=2026-12-24');
    await expect(page.getByText('Radio rotation').first()).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await fits(page)).toBe(true);
  });
}

test('shows the key of the open section on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/log');
  const key = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Log' });
  await expect(key).toBeInViewport({ ratio: 1 });
});
