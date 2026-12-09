import { describe, expect, it } from 'vitest';
import { loadEnemies, loadWeapons } from '../../src/data';
import {
  computeDps,
  createRng,
  enemyHpForLevel,
  inTargetCone,
  segmentHitsCircle,
  steerToward,
} from '../../src/logic/combat';

describe('weapons.json (PRD 4.2, early guns weakened: the user found the start too easy)', () => {
  const w = loadWeapons();
  it.each([
    ['pistol', 14],
    ['smg', 30],
    ['rifle', 60],
    ['shotgun', 90],
    ['minigun', 108],
  ] as const)('%s deals %i DPS per soldier', (id, dps) => {
    expect(computeDps(1, w[id])).toBeCloseTo(dps, 9);
  });

  it('tiers increase 1..5 and rifle pierces one enemy', () => {
    expect(Object.values(w).map((x) => x.tier)).toEqual([1, 2, 3, 4, 5]);
    expect(w.rifle.pierce).toBe(1);
    expect(w.shotgun.pellets).toBe(5);
  });
});

describe('computeDps', () => {
  it('multiplies N, damage, rate, pellets and both multipliers', () => {
    const w = { damage: 10, fireRate: 2, pellets: 1 };
    expect(computeDps(30, w)).toBe(600);
    expect(computeDps(30, w, 1.2, 1.5)).toBeCloseTo(1080, 9);
  });
});

describe('enemyHpForLevel (PRD 4.5)', () => {
  const e = loadEnemies();
  it('pocong HP 20 at level 1, +15% per level', () => {
    expect(enemyHpForLevel(e.types.pocong.hp, 1, e.hpScalePerLevel)).toBe(20);
    expect(enemyHpForLevel(20, 5, 0.15)).toBeCloseTo(32, 9);
  });
});

describe('inTargetCone (±25°, forward = −Z)', () => {
  it('accepts targets straight ahead within range', () => {
    expect(inTargetCone(0, 0, 0, -10, 22, 25)).toBe(true);
  });
  it('rejects targets behind, beside, or out of range', () => {
    expect(inTargetCone(0, 0, 0, 2, 22, 25)).toBe(false);
    expect(inTargetCone(0, 0, 5, -1, 22, 25)).toBe(false); // ~79° off-axis
    expect(inTargetCone(0, 0, 0, -23, 22, 25)).toBe(false);
  });
  it('edge of the cone', () => {
    const z = -10;
    const edge = 10 * Math.tan((25 * Math.PI) / 180);
    expect(inTargetCone(0, 0, edge - 0.01, z, 22, 25)).toBe(true);
    expect(inTargetCone(0, 0, edge + 0.01, z, 22, 25)).toBe(false);
  });
});

describe('steerToward (homing)', () => {
  it('turns by at most maxTurn per call', () => {
    const dir = { x: 0, z: -1 };
    steerToward(dir, 0, 0, 10, 0, Math.PI / 4); // target 90° to the right
    expect(Math.atan2(dir.x, -dir.z)).toBeCloseTo(Math.PI / 4, 6);
    expect(Math.hypot(dir.x, dir.z)).toBeCloseTo(1, 9);
  });
  it('snaps onto the target when the turn needed is small', () => {
    const dir = { x: 0, z: -1 };
    steerToward(dir, 0, 0, 1, -10, Math.PI / 2);
    expect(dir.x / -dir.z).toBeCloseTo(0.1, 6);
  });
  it('turns the short way across ±180°', () => {
    const dir = { x: -0.0001, z: 1 };
    steerToward(dir, 0, 0, 0.0001, 5, 0.1);
    expect(dir.z).toBeGreaterThan(0.99);
  });
});

describe('segmentHitsCircle', () => {
  it('detects a pass-through that point checks would miss', () => {
    // Bullet jumps from z=1 to z=-1, zombie at z=0: both endpoints are outside r.
    expect(segmentHitsCircle(0, 1, 0, -1, 0, 0, 0.4)).toBe(true);
  });
  it('misses when the closest approach is outside r', () => {
    expect(segmentHitsCircle(-1, 0, 1, 0, 0, 0.5, 0.4)).toBe(false);
  });
  it('handles zero-length segments', () => {
    expect(segmentHitsCircle(0, 0, 0, 0, 0.3, 0, 0.4)).toBe(true);
  });
});

describe('createRng', () => {
  it('is deterministic and in [0, 1)', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 100; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
