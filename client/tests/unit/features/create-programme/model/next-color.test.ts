import { expect, it } from 'vitest';

import { nextColor } from '@/features/create-programme/model/next-color';

it('gives every programme a hue of its own while there are any', () => {
  const used: string[] = [];
  for (let index = 0; index < 11; index += 1) {
    used.push(nextColor(used));
  }

  expect(new Set(used).size).toBe(11);
  expect(nextColor(used)).toBe(used[0]);
  expect(nextColor([used[0]?.toUpperCase() ?? ''])).toBe(used[1]);
});
