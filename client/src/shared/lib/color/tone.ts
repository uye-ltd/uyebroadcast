import { formatHex, parseHex, toGamut, toOklch } from './oklch';

/** Colors of a block tinted with a chosen color, as `#rrggbb`. Wheat text is readable on both fills. */
export interface ColorTone {
  /** Ground of the block. */
  readonly fill: string;
  /** Ground of a block that is over. */
  readonly past: string;
  /** Bright stripe that shows the chosen color itself. */
  readonly stripe: string;
}

// Any choice lands on the same lightness, so contrast does not depend on it; only hue and chroma do.
const FILL = { lightness: 0.4, maxChroma: 0.13 };
const PAST = { lightness: 0.27, maxChroma: 0.045 };
const MIN_STRIPE_LIGHTNESS = 0.7;

/** Derives readable block colors from any `#rrggbb`; an unreadable value gives greys. */
export function colorTone(hex: string): ColorTone {
  const source = toOklch(parseHex(hex) ?? [0.2, 0.2, 0.2]);
  const at = (lightness: number, maxChroma: number): string =>
    formatHex(toGamut({ ...source, lightness, chroma: Math.min(source.chroma, maxChroma) }));
  return {
    fill: at(FILL.lightness, FILL.maxChroma),
    past: at(PAST.lightness, PAST.maxChroma),
    stripe: at(Math.max(source.lightness, MIN_STRIPE_LIGHTNESS), source.chroma),
  };
}
