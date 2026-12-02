import { describe, expect, it } from 'vitest';
import { loadWeapons } from '../../src/data';
import { applyReward, rewardLabel, rewardsEarned, type Loadout } from '../../src/logic/rewards';

const W = loadWeapons();
const loadout = (weaponId = 'pistol', squadCount = 5): Loadout => ({ weaponId, dmgMult: 1, rateMult: 1, squadCount });

describe('applyReward — weapons never go down a tier (PRD 4.2)', () => {
  it('upgrades to a stronger weapon', () => {
    const s = loadout('pistol');
    expect(applyReward(s, { type: 'weapon', id: 'smg' }, W, 200, 10)).toBe('weaponUpgrade');
    expect(s.weaponId).toBe('smg');
    expect(s.dmgMult).toBe(1);
  });

  it('can skip tiers (pistol → minigun)', () => {
    const s = loadout('pistol');
    applyReward(s, { type: 'weapon', id: 'minigun' }, W, 200, 10);
    expect(s.weaponId).toBe('minigun');
  });

  it('a weaker weapon becomes +10% damage instead of a downgrade', () => {
    const s = loadout('rifle');
    expect(applyReward(s, { type: 'weapon', id: 'smg' }, W, 200, 10)).toBe('weaponBonus');
    expect(s.weaponId).toBe('rifle');
    expect(s.dmgMult).toBeCloseTo(1.1, 9);
  });

  it('the same weapon again also becomes +10% damage', () => {
    const s = loadout('smg');
    applyReward(s, { type: 'weapon', id: 'smg' }, W, 200, 10);
    applyReward(s, { type: 'weapon', id: 'pistol' }, W, 200, 10);
    expect(s.weaponId).toBe('smg');
    expect(s.dmgMult).toBeCloseTo(1.21, 9);
  });

  it('tier never decreases over any sequence of weapon rewards', () => {
    const s = loadout('pistol');
    const ids = ['rifle', 'pistol', 'minigun', 'smg', 'shotgun', 'pistol'];
    let tier = W.pistol.tier;
    for (const id of ids) {
      applyReward(s, { type: 'weapon', id }, W, 200, 10);
      const now = W[s.weaponId as keyof typeof W].tier;
      expect(now).toBeGreaterThanOrEqual(tier);
      tier = now;
    }
    expect(s.weaponId).toBe('minigun');
  });
});

describe('applyReward — soldiers and power', () => {
  it('Recruit adds soldiers, capped at maxSoldiers', () => {
    const s = loadout('pistol', 5);
    applyReward(s, { type: 'soldiers', value: 4 }, W, 200, 10);
    expect(s.squadCount).toBe(9);
    s.squadCount = 198;
    applyReward(s, { type: 'soldiers', value: 10 }, W, 200, 10);
    expect(s.squadCount).toBe(200);
  });

  it('Power: +15% damage or ×1.2 fire rate (PRD 4.4)', () => {
    const s = loadout();
    applyReward(s, { type: 'power', op: 'dmg', value: 15 }, W, 200, 10);
    applyReward(s, { type: 'power', op: 'rate', value: 1.2 }, W, 200, 10);
    expect(s.dmgMult).toBeCloseTo(1.15, 9);
    expect(s.rateMult).toBeCloseTo(1.2, 9);
  });
});

describe('rewardsEarned — Reward Stack thresholds 66% / 33% / 0%', () => {
  it('single-reward barrel pays only when HP is gone', () => {
    expect(rewardsEarned(100, 100, 1)).toBe(0);
    expect(rewardsEarned(1, 100, 1)).toBe(0);
    expect(rewardsEarned(0, 100, 1)).toBe(1);
    expect(rewardsEarned(-20, 100, 1)).toBe(1);
  });

  it('three rewards unlock at 66.7%, 33.3% and 0%', () => {
    const max = 300;
    expect(rewardsEarned(300, max, 3)).toBe(0);
    expect(rewardsEarned(201, max, 3)).toBe(0);
    expect(rewardsEarned(200, max, 3)).toBe(1);
    expect(rewardsEarned(101, max, 3)).toBe(1);
    expect(rewardsEarned(100, max, 3)).toBe(2);
    expect(rewardsEarned(1, max, 3)).toBe(2);
    expect(rewardsEarned(0, max, 3)).toBe(3);
  });

  it('handles empty reward lists', () => {
    expect(rewardsEarned(0, 100, 0)).toBe(0);
  });
});

describe('rewardLabel', () => {
  it('names weapons and formats numbers', () => {
    expect(rewardLabel({ type: 'weapon', id: 'smg' }, W)).toBe('SMG');
    expect(rewardLabel({ type: 'soldiers', value: 6 }, W)).toBe('+6');
    expect(rewardLabel({ type: 'power', op: 'dmg', value: 15 }, W)).toBe('+15% DMG');
    expect(rewardLabel({ type: 'power', op: 'rate', value: 1.2 }, W)).toBe('×1.2 RATE');
  });
});
