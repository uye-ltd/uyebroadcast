import { describe, expect, it } from 'vitest';

import { formatHex, parseHex } from '@/shared/lib/color/oklch';
import { COLOR_PALETTE } from '@/shared/lib/color/palette';
import { colorTone } from '@/shared/lib/color/tone';

const TEXT = '#f5deb3';
const MUTED = '#aaaaaa';

function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex)!;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light! + 0.05) / (dark! + 0.05);
}

// Every corner and step of the RGB cube, including what an editor should not choose.
const STEPS = ['00', '33', '66', '99', 'cc', 'ff'];
const COLORS = STEPS.flatMap((r) => STEPS.flatMap((g) => STEPS.map((b) => `#${r}${g}${b}`)));

describe('colorTone', () => {
  it('keeps text readable on any chosen color', () => {
    const worst = COLORS.map((color) => {
      const tone = colorTone(color);
      return {
        fill: contrast(TEXT, tone.fill),
        past: contrast(MUTED, tone.past),
        stripe: contrast(tone.stripe, tone.fill),
      };
    });

    expect(Math.min(...worst.map(({ fill }) => fill))).toBeGreaterThanOrEqual(4.5);
    expect(Math.min(...worst.map(({ past }) => past))).toBeGreaterThanOrEqual(4.5);
    expect(Math.min(...worst.map(({ stripe }) => stripe))).toBeGreaterThanOrEqual(3);
  });

  it('shows the palette colors as they are and tells their blocks apart', () => {
    for (const { value } of COLOR_PALETTE) {
      expect(colorTone(value).stripe).toBe(value);
      // The check mark on a swatch is black.
      expect(contrast(value, '#000000')).toBeGreaterThanOrEqual(4.5);
    }
    expect(new Set(COLOR_PALETTE.map(({ value }) => colorTone(value).fill)).size).toBe(
      COLOR_PALETTE.length,
    );
  });

  it('lightens the stripe of a dark color', () => {
    expect(luminance(colorTone('#000033').stripe)).toBeGreaterThan(luminance('#000033'));
  });

  it('falls back to greys for a value that is not a color', () => {
    const [r, g, b] = parseHex(colorTone('wheat').fill)!;

    expect(Math.abs(r - g)).toBeLessThan(0.001);
    expect(Math.abs(g - b)).toBeLessThan(0.001);
  });
});

describe('formatHex', () => {
  it('reverses parseHex', () => {
    for (const color of COLORS) {
      expect(formatHex(parseHex(color)!)).toBe(color);
    }
  });
});
