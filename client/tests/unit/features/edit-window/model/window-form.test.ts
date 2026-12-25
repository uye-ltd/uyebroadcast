import { describe, expect, it } from 'vitest';

import {
  addOption,
  removeOption,
  sharesState,
  windowOf,
} from '@/features/edit-window/model/window-form';

const weights = (options: ReturnType<typeof addOption>) => options.map(({ weight }) => weight);

describe('the shares of a window', () => {
  it('stay even while they were even', () => {
    const three = addOption(addOption(addOption([], 'a'), 'b'), 'c');

    expect(weights(three)).toEqual([34, 33, 33]);
    expect(weights(removeOption(three, 'a'))).toEqual([50, 50]);
  });

  it('keeps chosen shares and gives the newcomer the rest', () => {
    const [first, second] = addOption(addOption([], 'a'), 'b');
    const chosen = [
      { ...first!, weight: 70 },
      { ...second!, weight: 20 },
    ];

    expect(weights(addOption(chosen, 'c'))).toEqual([70, 20, 10]);
    expect(
      weights(
        addOption(
          [
            { ...first!, weight: 100 },
            { ...second!, weight: 5 },
          ],
          'c',
        ),
      ),
    ).toEqual([100, 5, null]);
    expect(weights(removeOption(chosen, 'b'))).toEqual([70]);
  });

  it('says how far from 100 they are', () => {
    const [only] = addOption([], 'a');

    expect(sharesState([only!])).toBe('Shares add up to 100%.');
    expect(sharesState([{ ...only!, weight: 70 }])).toContain('30% missing');
    expect(sharesState([only!, { ...only!, weight: 10 }])).toContain('10% too many');
  });

  it('makes a window only from a complete form', () => {
    const options = addOption([], 'a');

    expect(windowOf({ start: 60, options, days: [0] }, 30)).toMatchObject({ start: 60, end: 90 });
    expect(windowOf({ start: 60, options: [], days: [0] }, null)).toBeNull();
    expect(
      windowOf({ start: 60, options: [{ ...options[0]!, weight: 90 }], days: [0] }, 30),
    ).toBeNull();
  });
});
