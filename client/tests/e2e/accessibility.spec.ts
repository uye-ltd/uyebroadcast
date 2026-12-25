import AxeBuilder from '@axe-core/playwright';

import { expect, test } from './fixtures';

for (const path of ['/', '/programmes', '/rules', '/channels', '/archive', '/log', '/missing']) {
  test(`has no detectable accessibility violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      // Height is time in the grid, so the shortest airings are small until it is zoomed in;
      // `schedule.spec.ts` checks them there.
      .exclude('[data-detail="line"], [data-detail="bar"]')
      .analyze();

    expect(results.violations).toEqual([]);
  });
}
