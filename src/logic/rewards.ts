/** Barrel / Reward Stack rewards (PRD 4.2 & 4.4). Pure, no three.js. */

export type Reward =
  | { type: 'weapon'; id: string }
  | { type: 'soldiers'; value: number }
  /** dmg: value = percent (15 → +15%); rate: value = multiplier (1.2). */
  | { type: 'power'; op: 'dmg' | 'rate'; value: number };

export interface Loadout {
  weaponId: string;
  dmgMult: number;
  rateMult: number;
  squadCount: number;
}

export type RewardOutcome = 'weaponUpgrade' | 'weaponBonus' | 'soldiers' | 'power';

/**
 * Applies one reward to the squad (writes into `s`).
 * Weapons never go down a tier: a weapon that is not stronger than the
 * current one turns into +`duplicateBonusPct`% damage instead (PRD 4.2).
 */
export function applyReward(
  s: Loadout,
  reward: Reward,
  weaponTiers: Readonly<Record<string, { tier: number }>>,
  maxSoldiers: number,
  duplicateBonusPct: number,
): RewardOutcome {
  switch (reward.type) {
    case 'weapon': {
      const next = weaponTiers[reward.id];
      const current = weaponTiers[s.weaponId];
      if (next && (!current || next.tier > current.tier)) {
        s.weaponId = reward.id;
        return 'weaponUpgrade';
      }
      s.dmgMult *= 1 + duplicateBonusPct / 100;
      return 'weaponBonus';
    }
    case 'soldiers':
      s.squadCount = Math.max(0, Math.min(maxSoldiers, Math.floor(s.squadCount + reward.value)));
      return 'soldiers';
    case 'power':
      if (reward.op === 'dmg') s.dmgMult *= 1 + reward.value / 100;
      else if (reward.value > 0) s.rateMult *= reward.value;
      return 'power';
  }
}

/**
 * How many of a target's `count` rewards have been earned at `hp`.
 * Thresholds are evenly spaced: 3 rewards → at 66%, 33% and 0% HP (PRD 4.4);
 * a single-reward barrel pays out only at 0 HP.
 */
export function rewardsEarned(hp: number, maxHp: number, count: number): number {
  if (count <= 0 || !(maxHp > 0)) return 0;
  if (hp <= 0) return count;
  let earned = 0;
  for (let k = 1; k <= count; k++) {
    if (hp <= maxHp * (1 - k / count) + 1e-9) earned = k;
  }
  return earned;
}

/** Short text for a reward icon. */
export function rewardLabel(reward: Reward, weaponNames: Readonly<Record<string, { name: string }>>): string {
  switch (reward.type) {
    case 'weapon':
      return weaponNames[reward.id]?.name ?? reward.id;
    case 'soldiers':
      return `+${reward.value}`;
    case 'power':
      return reward.op === 'dmg' ? `+${reward.value}% DMG` : `×${reward.value} RATE`;
  }
}
