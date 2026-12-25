import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';

// Runs against the dev server: the component samples are not in the production build.
async function expectAccessible(page: Page, disabledRules: readonly string[] = []): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
    .exclude('.TanStackRouterDevtools')
    .exclude('.tsqd-parent-container')
    // Invisible stops with which Base UI passes the focus on around a popup; they never keep it.
    .exclude('[data-base-ui-focus-guard]')
    .disableRules([...disabledRules])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  // Contrast is measured on settled colors, not in the middle of a fade.
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

for (const path of ['/_kit', '/_kit/day']) {
  test(`has no detectable accessibility violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await expectAccessible(page);
  });
}

for (const [trigger, popup] of [
  ['Dialog', 'dialog'],
  ['Confirmation', 'alertdialog'],
  ['Popover', 'dialog'],
  ['Menu', 'menu'],
] as const) {
  test(`has no detectable accessibility violations in ${trigger}`, async ({ page }) => {
    await page.goto('/_kit');
    await page.getByRole('button', { name: trigger, exact: true }).click();
    await expect(page.getByRole(popup)).toBeVisible();

    await expectAccessible(page);

    await page.keyboard.press('Escape');
    await expect(page.getByRole(popup)).toBeHidden();
  });
}

test('chooses from a list with the keyboard', async ({ page }) => {
  await page.goto('/_kit');
  const select = page.getByRole('combobox', { name: 'Episode' });

  await select.press('Enter');
  await expect(page.getByRole('listbox')).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(select).toHaveText('In order');

  await page.getByRole('combobox', { name: 'Artist' }).fill('healer');
  await expect(page.getByRole('option')).toHaveCount(1);
  // While the list is open, Base UI hides the rest of the page from screen readers on purpose;
  // leaving the field with Tab closes the list and shows the page again.
  await expectAccessible(page, ['aria-hidden-focus']);
});
