import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';

const MORNING = '/programmes/00000000-0000-4000-8000-000000000002';
const WALK_EPISODE =
  '/programmes/00000000-0000-4000-8000-000000000001/episodes/00000000-0000-4000-8000-000000000011';

async function violations(page: Page): Promise<unknown[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .analyze();
  return results.violations;
}

test('builds an episode of a new programme and marks it ready', async ({ page }) => {
  await page.goto('/programmes');
  await page.getByRole('button', { name: 'New programme' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Вечерний эфир');
  await page.getByRole('textbox', { name: 'Length' }).fill('8');
  await page.getByRole('button', { name: 'Create programme' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Вечерний эфир' })).toBeVisible();

  await page.getByRole('button', { name: 'New episode' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Episode 1' })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search the catalogue' }).fill('roygbiv');
  const found = page.getByRole('list', { name: 'Found tracks' });
  await expect(found.getByRole('listitem').first()).toContainText('Roygbiv');
  const first = found.getByRole('button', { name: /^Add Roygbiv/ }).first();
  // From the search field down to the first result, then on by the keyboard alone.
  await page.getByRole('searchbox', { name: 'Search the catalogue' }).press('ArrowDown');
  await expect(first).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');

  const handles = page.getByRole('button', { name: /^Reorder/ });
  await expect(handles).toHaveCount(2);
  await handles.first().press('Alt+ArrowDown');
  await expect(handles.nth(1)).toBeFocused();
  await expect(handles.nth(1)).toHaveAccessibleName(/Reorder Roygbiv, position 2 of 2/);

  await page.getByRole('checkbox', { name: 'Ready for air' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Ready for air' })).toBeChecked();
});

test('has no detectable accessibility violations on a programme', async ({ page }) => {
  await page.goto(MORNING);
  await expect(page.getByRole('table', { name: 'Episodes' })).toBeVisible();

  expect(await violations(page)).toEqual([]);
});

for (const width of [1440, 390]) {
  test(`has no detectable accessibility violations in the editor at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(WALK_EPISODE);
    await expect(page.getByRole('list', { name: 'Tracklist' })).toBeVisible();
    await page
      .getByRole('button', { name: /^Play / })
      .filter({ visible: true })
      .first()
      .click();
    await expect(page.getByRole('region', { name: 'Player' })).toBeVisible();

    expect(await violations(page)).toEqual([]);
  });
}
