import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';

async function violations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  return results.violations;
}

// The mock server lives as long as the page, so the sections are reached by their links.
const section = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();

async function halfDayProgramme(page: Page, title: string): Promise<void> {
  await section(page, 'Programmes');
  await page.getByRole('button', { name: 'New programme' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await page.getByRole('textbox', { name: 'Length' }).fill('720');
  await page.getByRole('button', { name: 'Create programme' }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

/** Fills the empty time with the two programmes, 70 to 30. */
async function fill(page: Page, gap: string): Promise<void> {
  await page.getByRole('button', { name: `Fill ${gap}, every day` }).click();
  const panel = page.getByRole('dialog', { name: 'New window' });
  for (const title of ['Long night', 'Long day']) {
    await panel.getByRole('combobox', { name: 'Add a programme' }).click();
    await page.getByRole('option', { name: title }).click();
  }
  const shares = panel.getByRole('textbox', { name: 'Share' });
  await shares.first().fill('70');
  await shares.last().fill('30');
  await shares.last().press('Tab');
  await expect(panel.getByText('Shares add up to 100%.')).toBeVisible();
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(panel).toBeHidden();
}

test('covers the week of a new channel with two windows', async ({ page }) => {
  await page.goto('/');
  await halfDayProgramme(page, 'Long night');
  await halfDayProgramme(page, 'Long day');

  await section(page, 'Channels');
  await page.getByRole('button', { name: 'New channel' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Night');
  await page.getByRole('button', { name: 'Create channel' }).click();
  await page.getByRole('link', { name: 'Rules of Night' }).click();

  await expect(page.getByRole('heading', { name: /7 of 7 days will not air/ })).toBeVisible();
  await fill(page, '00:00–24:00');
  await fill(page, '12:00–24:00');

  await expect(page.getByText('Covered', { exact: true })).toHaveCount(7);
  await expect(page.getByRole('heading', { name: /will not air/ })).toBeHidden();
  await expect(page.getByText(/No day has been built from these rules yet/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Monday 12:00–24:00: Long night 70%, Long day 30%/ }),
  ).toBeVisible();
});

for (const width of [1440, 390]) {
  test(`has no detectable accessibility violations in the panels at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/rules');
    await page.getByRole('button', { name: /^Monday 06:00–07:00/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await violations(page)).toEqual([]);

    await page.goto('/channels');
    await page.getByRole('button', { name: 'Edit Yurets' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}
