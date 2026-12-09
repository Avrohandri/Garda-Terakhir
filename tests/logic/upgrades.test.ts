import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { runBonus, upgradeCost } from '../../src/logic/upgrades';

const meta = loadGameData().meta;

describe('upgrades (PRD 4.6)', () => {
  it('cost is 50 × 1.35^level, rounded', () => {
    expect([0, 1, 2, 5, 10].map((l) => upgradeCost(l, meta))).toEqual([50, 68, 91, 224, 1005]);
  });

  it('each level adds +1 starting soldier, +5% damage or +5% fire rate', () => {
    expect(runBonus({ soldiers: 0, damage: 0, fireRate: 0 }, meta)).toEqual({ soldiers: 0, dmgMult: 1, rateMult: 1 });
    const b = runBonus({ soldiers: 3, damage: 4, fireRate: 2 }, meta);
    expect(b.soldiers).toBe(3);
    expect(b.dmgMult).toBeCloseTo(1.2, 9);
    expect(b.rateMult).toBeCloseTo(1.1, 9);
  });
});
