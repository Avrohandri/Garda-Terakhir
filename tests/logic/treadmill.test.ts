import { describe, expect, it } from 'vitest';
import { moduleFrontZ, positiveMod } from '../../src/logic/treadmill';

const COUNT = 4;
const LENGTH = 120;
const NEAR_Z = 15;

function fronts(distance: number): number[] {
  return Array.from({ length: COUNT }, (_, i) => moduleFrontZ(i, COUNT, LENGTH, distance, NEAR_Z));
}

describe('positiveMod', () => {
  it('always returns a value in [0, m)', () => {
    expect(positiveMod(5, 3)).toBe(2);
    expect(positiveMod(-1, 3)).toBe(2);
    expect(positiveMod(-3, 3)).toBe(0);
    expect(positiveMod(0, 3)).toBe(0);
  });
});

describe('moduleFrontZ', () => {
  it('lays modules out back to back at distance 0', () => {
    expect(fronts(0)).toEqual([NEAR_Z + LENGTH, NEAR_Z, NEAR_Z - LENGTH, NEAR_Z - 2 * LENGTH]);
  });

  it('moves modules toward the camera (+Z) as distance grows', () => {
    const a = moduleFrontZ(1, COUNT, LENGTH, 10, NEAR_Z);
    const b = moduleFrontZ(1, COUNT, LENGTH, 16, NEAR_Z);
    expect(b - a).toBeCloseTo(6, 9);
  });

  it('covers [nearZ − (count−1)·length, nearZ] without gaps for any distance', () => {
    for (let d = 0; d < 2000; d += 7.3) {
      const sorted = fronts(d).sort((x, y) => y - x);
      // Modules are exactly one length apart: no gaps, no overlaps.
      for (let i = 1; i < sorted.length; i++) {
        expect((sorted[i - 1] ?? 0) - (sorted[i] ?? 0)).toBeCloseTo(LENGTH, 6);
      }
      const nearest = sorted[0] ?? 0;
      const farthestBack = (sorted[sorted.length - 1] ?? 0) - LENGTH;
      expect(nearest).toBeGreaterThanOrEqual(NEAR_Z);
      expect(farthestBack).toBeLessThanOrEqual(NEAR_Z - (COUNT - 1) * LENGTH);
    }
  });

  it('is periodic with period count · length', () => {
    expect(fronts(37)).toEqual(fronts(37 + COUNT * LENGTH).map((z) => expect.closeTo(z, 6)));
  });
});
