/** Red, green, and blue in linear light, from 0 to 1. */
export type LinearRgb = readonly [number, number, number];

/** OKLCH color: lightness from 0 to 1, chroma, and hue in radians. */
export interface Oklch {
  readonly lightness: number;
  readonly chroma: number;
  readonly hue: number;
}

const HEX = /^#[0-9a-f]{6}$/i;

const decode = (value: number): number =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

const encode = (value: number): number =>
  value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

/** Parses `#rrggbb`; `null` for anything else. */
export function parseHex(hex: string): LinearRgb | null {
  if (!HEX.test(hex)) {
    return null;
  }
  const channel = (start: number): number =>
    decode(Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  return [channel(1), channel(3), channel(5)];
}

/** Formats linear RGB as `#rrggbb`, clipping what is outside sRGB. */
export function formatHex(rgb: LinearRgb): string {
  const channel = (value: number): string =>
    Math.round(encode(Math.min(1, Math.max(0, value))) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${rgb.map(channel).join('')}`;
}

/** Converts linear RGB to OKLCH. */
export function toOklch([r, g, b]: LinearRgb): Oklch {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    lightness: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    chroma: Math.hypot(a, bb),
    hue: Math.atan2(bb, a),
  };
}

function toRgb({ lightness, chroma, hue }: Oklch): LinearRgb {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

// Rounding puts pure sRGB colors a little outside their own gamut.
const TOLERANCE = 0.0005;

const inGamut = (rgb: LinearRgb): boolean =>
  rgb.every((value) => value >= -TOLERANCE && value <= 1 + TOLERANCE);

/** Converts OKLCH to linear RGB, giving up chroma until the color fits into sRGB. */
export function toGamut(color: Oklch): LinearRgb {
  let chroma = color.chroma;
  let rgb = toRgb(color);
  while (!inGamut(rgb) && chroma > 0.001) {
    chroma *= 0.97;
    rgb = toRgb({ ...color, chroma });
  }
  return rgb;
}
