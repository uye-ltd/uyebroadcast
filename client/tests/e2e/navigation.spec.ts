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

test('goes through the sections from the keyboard', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Schedule' })).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  for (const section of ['Programmes', 'Rules', 'Channels', 'Archive', 'Log', 'Schedule']) {
    await page.getByRole('navigation').getByRole('link', { name: section }).press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: section })).toBeVisible();
    await expect(page).toHaveTitle(`${section} · ${APP_NAME}`);
  }
});

test('fits the window on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/programmes');
  await expect(page.getByRole('heading', { name: 'Programmes', exact: true })).toBeVisible();

  const { scrollWidth, scrollHeight } = await page.evaluate(() => {
    const { scrollWidth: width, scrollHeight: height } = document.documentElement;
    return { scrollWidth: width, scrollHeight: height };
  });
  expect(scrollWidth).toBeLessThanOrEqual(390);
  expect(scrollHeight).toBeLessThanOrEqual(844);
});

test('leaves the component samples out of the production build', async ({ page }) => {
  await page.goto('/_kit');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test.describe('signing out', () => {
  // The browser reports the 401 that says the session is over.
  test.use({ allowedBrowserErrors: [/401/] });

  test('returns to the sign-in screen', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'editor' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();

    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  });
});
