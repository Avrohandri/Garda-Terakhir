/** Permanent upgrades bought in the main menu (PRD 4.6). Pure. */

export type UpgradeId = 'soldiers' | 'damage' | 'fireRate';
export const UPGRADE_IDS: readonly UpgradeId[] = ['soldiers', 'damage', 'fireRate'];

export interface MetaConfig {
  upgradeBaseCost: number;
  upgradeCostGrowth: number;
  maxUpgradeLevel: number;
  /** soldiers: +step soldiers per level; damage / fireRate: +step % per level. */
  upgrades: Record<UpgradeId, { name: string; step: number }>;
}

export type UpgradeLevels = Record<UpgradeId, number>;

/** What the upgrades add to every run. */
export interface RunBonus {
  soldiers: number;
  dmgMult: number;
  rateMult: number;
}

export const NO_BONUS: Readonly<RunBonus> = { soldiers: 0, dmgMult: 1, rateMult: 1 };

/** Price of the next level when the upgrade is at `level`: 50 × 1.35^level, rounded. */
export function upgradeCost(level: number, meta: MetaConfig): number {
  return Math.round(meta.upgradeBaseCost * meta.upgradeCostGrowth ** level);
}

export function runBonus(levels: UpgradeLevels, meta: MetaConfig): RunBonus {
  const u = meta.upgrades;
  return {
    soldiers: levels.soldiers * u.soldiers.step,
    dmgMult: 1 + (levels.damage * u.damage.step) / 100,
    rateMult: 1 + (levels.fireRate * u.fireRate.step) / 100,
  };
}
