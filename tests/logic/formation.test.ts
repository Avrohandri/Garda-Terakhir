import { describe, expect, it } from 'vitest';
import {
  formationHalfWidth,
  hexFormation,
  soldiersPerVisible,
  visibleSoldierCount,
} from '../../src/logic/formation';

const SPACING = 0.6;

describe('hexFormation', () => {
  it('returns exactly `count` slots, the first one at the center', () => {
    expect(hexFormation(0, SPACING)).toEqual([]);
    expect(hexFormation(1, SPACING)).toEqual([{ x: 0, z: 0 }]);
    expect(hexFormation(60, SPACING)).toHaveLength(60);
  });

  it('never puts two soldiers closer than the spacing', () => {
    const slots = hexFormation(60, SPACING);
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const a = slots[i]!;
        const b = slots[j]!;
        // Slots are rounded to 0.1 mm for stable sorting, so allow 1 mm slack.
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(SPACING - 1e-3);
      }
    }
  });

  it('is a prefix: adding soldiers never moves existing ones', () => {
    const small = hexFormation(17, SPACING);
    const big = hexFormation(60, SPACING);
    expect(big.slice(0, 17)).toEqual(small);
  });

  it('fills the first ring symmetrically', () => {
    const ring = hexFormation(7, SPACING).slice(1);
    const sumX = ring.reduce((s, p) => s + p.x, 0);
    const sumZ = ring.reduce((s, p) => s + p.z, 0);
    expect(sumX).toBeCloseTo(0, 6);
    expect(sumZ).toBeCloseTo(0, 6);
  });

  it('stays a compact blob (centroid near the middle) for every N', () => {
    for (let n = 1; n <= 60; n++) {
      const slots = hexFormation(n, SPACING);
      const cx = slots.reduce((s, p) => s + p.x, 0) / n;
      expect(Math.abs(cx)).toBeLessThan(SPACING);
    }
  });
});

describe('formationHalfWidth', () => {
  const slots = hexFormation(60, SPACING);

  it('is just the soldier radius for a single soldier', () => {
    expect(formationHalfWidth(slots, 1)).toBeCloseTo(0.28, 6);
    expect(formationHalfWidth(slots, 0)).toBe(0);
  });

  it('grows roughly with √N and never shrinks as N grows', () => {
    let prev = 0;
    for (let n = 1; n <= 60; n++) {
      const w = formationHalfWidth(slots, n);
      expect(w).toBeGreaterThanOrEqual(prev);
      prev = w;
    }
    const ratio = formationHalfWidth(slots, 60) / formationHalfWidth(slots, 15);
    expect(ratio).toBeGreaterThan(1.4);
    expect(ratio).toBeLessThan(2.6);
  });

  it('60 soldiers still fit inside the 9 m road', () => {
    expect(formationHalfWidth(slots, 60) * 2).toBeLessThan(9);
  });
});

describe('render cap (60 visible soldiers)', () => {
  it('draws every soldier up to the cap', () => {
    expect(visibleSoldierCount(0, 60)).toBe(0);
    expect(visibleSoldierCount(1, 60)).toBe(1);
    expect(visibleSoldierCount(60, 60)).toBe(60);
  });

  it('caps at 60 and each drawn soldier stands for N/60', () => {
    expect(visibleSoldierCount(200, 60)).toBe(60);
    expect(soldiersPerVisible(200, 60)).toBeCloseTo(200 / 60, 9);
    expect(soldiersPerVisible(30, 60)).toBe(1);
    expect(soldiersPerVisible(0, 60)).toBe(0);
  });
});
