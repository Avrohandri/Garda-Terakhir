import { z } from 'zod';
import { UPGRADE_IDS, upgradeCost, type MetaConfig, type UpgradeId } from '../logic/upgrades';

/** Everything that survives a reload (PRD 7: coins, upgrades, level reached). Pure. */
const level = z.number().int().min(0).max(1000).catch(0);
const flag = z.boolean().catch(true);

export const saveSchema = z.object({
  version: z.literal(1),
  coins: z.number().int().min(0).catch(0),
  /** Highest level the player may start. */
  unlocked: z.number().int().min(1).catch(1),
  /** Best stars per level id (as a string key). */
  stars: z.record(z.string(), z.number().int().min(0).max(3)).catch({}),
  upgrades: z.object({ soldiers: level, damage: level, fireRate: level }).catch({ soldiers: 0, damage: 0, fireRate: 0 }),
  settings: z.object({ sound: flag, music: flag, vibration: flag }).catch({ sound: true, music: true, vibration: true }),
});

export type SaveData = z.infer<typeof saveSchema>;
export type SettingId = keyof SaveData['settings'];

export function defaultSave(): SaveData {
  return {
    version: 1,
    coins: 0,
    unlocked: 1,
    stars: {},
    upgrades: { soldiers: 0, damage: 0, fireRate: 0 },
    settings: { sound: true, music: true, vibration: true },
  };
}

/** Reads stored JSON. Broken fields fall back to their defaults; anything unreadable gives a fresh save. */
export function parseSave(raw: string | null): SaveData {
  if (!raw) return defaultSave();
  try {
    const parsed = saveSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : defaultSave();
  } catch {
    return defaultSave();
  }
}

export interface RunResult {
  won: boolean;
  level: number;
  /** Coins earned this run (kills, boss, star bonus). */
  coins: number;
  stars: number;
}

/** Banks a finished run: coins are kept win or lose; a win unlocks the next level. */
export function applyRunResult(save: SaveData, run: RunResult, levelCount: number): void {
  save.coins += Math.max(0, Math.floor(run.coins));
  if (!run.won) return;
  save.unlocked = Math.max(save.unlocked, Math.min(levelCount, run.level + 1));
  const key = String(run.level);
  save.stars[key] = Math.max(save.stars[key] ?? 0, run.stars);
}

/**
 * Fits an older save to the current level list (the game went from 10 levels
 * to 6 in Dec 2026): unlock and stars of levels that no longer exist are dropped.
 * Returns true if anything changed.
 */
export function fitSaveToLevels(save: SaveData, levelCount: number): boolean {
  let changed = false;
  if (save.unlocked > levelCount) {
    save.unlocked = levelCount;
    changed = true;
  }
  for (const key of Object.keys(save.stars)) {
    if (Number(key) > levelCount) {
      delete save.stars[key];
      changed = true;
    }
  }
  return changed;
}

/** Buys one level of an upgrade. Returns false (and changes nothing) if it is maxed or unaffordable. */
export function buyUpgrade(save: SaveData, id: UpgradeId, meta: MetaConfig): boolean {
  const current = save.upgrades[id];
  if (current >= meta.maxUpgradeLevel) return false;
  const cost = upgradeCost(current, meta);
  if (save.coins < cost) return false;
  save.coins -= cost;
  save.upgrades[id] = current + 1;
  return true;
}

export { UPGRADE_IDS };
