import { COLOR_PALETTE } from '@/shared/lib/color';

const HUES: readonly string[] = COLOR_PALETTE.filter(({ label }) => label !== 'Grey').map(
  ({ value }) => value,
);

// Steps over neighbouring hues, so that programmes made one after another look different.
const STEP = 4;
const ORDER = HUES.map((_, index) => HUES[(index * STEP) % HUES.length] ?? '');

/** The hue that the fewest programmes have. */
export function nextColor(used: readonly string[]): string {
  const count = (color: string): number =>
    used.filter((value) => value.toLowerCase() === color).length;
  return ORDER.reduce((best, color) => (count(color) < count(best) ? color : best));
}
