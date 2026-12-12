import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { TAIL_GAP, TAIL_MAX, TAIL_MIN, tracerLength, tracerTail } from '../../src/logic/tracer';

describe('laser tails', () => {
  it('reach back almost to the previous shot', () => {
    expect(tracerTail(40, 5)).toBeCloseTo(8 - TAIL_GAP);
  });

  it('stay within the limits for every gun, even with a big fire rate bonus', () => {
    const { weapons, tuning } = loadGameData();
    for (const w of Object.values(weapons)) {
      for (const mult of [1, 2, 4]) {
        const tail = tracerTail(tuning.combat.bulletSpeed, w.fireRate * mult);
        expect(tail).toBeGreaterThanOrEqual(TAIL_MIN);
        expect(tail).toBeLessThanOrEqual(TAIL_MAX);
      }
    }
  });

  it('grow out of the muzzle instead of starting behind the shooter', () => {
    expect(tracerLength(8, 0, 40)).toBeLessThan(0.2);
    expect(tracerLength(8, 0.1, 40)).toBeCloseTo(4.15);
    expect(tracerLength(8, 5, 40)).toBe(8);
  });
});
