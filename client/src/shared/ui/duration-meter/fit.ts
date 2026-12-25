/** How a total length sits in its slot. */
export type Fit = 'short' | 'noise' | 'full' | 'over';

/** Compares `total` with `slot`; a difference up to `tolerance` is acceptable on both sides. */
export function fitOf(total: number, slot: number, tolerance: number): Fit {
  if (total < slot - tolerance) {
    return 'short';
  }
  if (total < slot) {
    return 'noise';
  }
  return total <= slot + tolerance ? 'full' : 'over';
}
