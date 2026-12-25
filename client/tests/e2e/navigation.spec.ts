import { APP_NAME } from '../../src/shared/config/app-name.ts';

import { expect, test } from './fixtures';

test('shows the schedule', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expect(page).toHaveTitle(`Schedule · ${APP_NAME}`);
});

test('shows not found for unknown URLs', async ({ page }) => {
  await page.goto('/does-not-exist');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page).toHaveTitle(`Page not found · ${APP_NAME}`);

  // Dots in a segment do not make a route a static file.
  for (const path of ['/reports/v1.2', '/users/alice@example.com']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  }
});

test('switches the color theme', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('combobox', { name: 'Theme' }).selectOption('dark');

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
