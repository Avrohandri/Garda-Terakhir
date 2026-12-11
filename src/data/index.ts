import barrelsJson from './barrels.json';
import enemiesJson from './enemies.json';
import metaJson from './meta.json';
import tuningJson from './tuning.json';
import weaponsJson from './weapons.json';
import type { CameraConfig } from '../logic/camera';
import type { MetaConfig } from '../logic/upgrades';

export interface Tuning {
  simulation: { tickRate: number; maxSubSteps: number };
  world: {
    /** Meters per second the world moves toward the camera. */
    scrollSpeed: number;
    roadWidth: number;
    /** Logical lane centers (x, meters) used for placing objects. */
    lanes: number[];
    spawnAhead: number;
    despawnBehind: number;
  };
  squad: {
    startSoldiers: number;
    maxSoldiers: number;
    maxVisibleSoldiers: number;
    spacing: number;
  };
  input: { dragSensitivity: number; lerpPerSecond: number; keyboardSpeed: number };
  gates: {
    /** Width of a single (one-lane) gate, meters. */
    singleWidth: number;
    capacity: number;
  };
  camera: CameraConfig;
  combat: {
    maxZombies: number;
    /** A bullet that kills keeps flying with its leftover damage. */
    overkillCarry: boolean;
    maxBullets: number;
    /** Spatial hash cell size, meters (PRD 7: 2 m). */
    gridCell: number;
    /** Half-angle of the targeting cone in front of each soldier (PRD 3: ±25°). */
    targetConeDeg: number;
    bulletSpeed: number;
    /** Max homing turn rate in °/s. The user wants shots mostly straight: 9 = 10% of the original 90. */
    homingDegPerSec: number;
    /** 0..1: how far a soldier turns from straight ahead toward the target's lead point (0.1 = 10%). */
    aimAssist: number;
    bulletRadius: number;
    muzzleHeight: number;
  };
  /** Endless random waves for testing (`?sandbox`). */
  sandbox: {
    enabled: boolean;
    hordeInterval: number;
    minCount: number;
    maxCount: number;
    spawnZ: number;
    /** Share of sandbox waves that are gate pairs. */
    gateChance: number;
    /** Share of sandbox waves that are barrel rows / reward stacks. */
    barrelChance: number;
  };
}

export type WeaponId = keyof typeof weaponsJson;
export type SkinId = 'teal' | 'amber' | 'violet';

export interface WeaponDef {
  tier: number;
  name: string;
  damage: number;
  /** Shots per second per soldier. */
  fireRate: number;
  pellets: number;
  spreadDeg: number;
  range: number;
  /** Extra enemies a bullet passes through. */
  pierce: number;
  knockback: number;
  skin: SkinId;
}

export type EnemyId = keyof typeof enemiesJson.types;

export interface EnemyDef {
  hp: number;
  /** m/s on top of scrollSpeed (PRD 3: zombies rush toward the squad). */
  speed: number;
  /** Soldiers lost on contact. */
  contactDamage: number;
  /**
   * Coins per kill. Fractions add up over the run (binary-exact values like 0.25 so
   * the sum never drifts); the bank only ever gets whole coins.
   */
  coin: number;
  radius: number;
  /** Lateral m/s toward the squad once close. */
  seekSpeed: number;
  knockbackImmune: boolean;
}

/** barrel = Weapon/Recruit/Power barrel, stack = Reward Stack, barricade = obstacle (PRD 4.4). */
export type BarrelKind = keyof typeof barrelsJson.types;

export interface BarrelData {
  /** Soldiers lost when an unbroken barrel reaches the squad (PRD 3: −2). */
  contactDamage: number;
  /** A weapon reward that is not an upgrade gives this much extra damage (PRD 4.2: +10%). */
  duplicateWeaponDmgPct: number;
  capacity: number;
  types: Record<BarrelKind, { radius: number }>;
}

export interface BossDef {
  radius: number;
  speed: number;
  hitInterval: number;
  coin: number;
  /** Bonus coins per star on a win. */
  starCoin: number;
  /** The boss charges from spawnZ to holdZ at entranceSpeed, then walks. */
  spawnZ: number;
  holdZ: number;
  entranceSpeed: number;
  /** HP fraction below which an enraging boss moves and hits enrageFactor× faster. */
  enrageBelow: number;
  enrageFactor: number;
}

/** One of the six giant ghosts; the boss changes every level (`bossIndexForLevel`). */
export interface BossVariant {
  id: EnemyId;
  name: string;
  /** Soldiers lost per blow. */
  hitDamage: number;
}

/** Boss variant index for a level: a new giant every level (wraps after the last). */
export function bossIndexForLevel(level: number, count: number): number {
  return (Math.max(1, level) - 1) % count;
}

export interface GameData {
  tuning: Tuning;
  weapons: Record<WeaponId, WeaponDef>;
  enemies: { hpScalePerLevel: number; boss: BossDef; bosses: BossVariant[]; types: Record<EnemyId, EnemyDef> };
  barrels: BarrelData;
  meta: MetaConfig;
}

/**
 * Creates a fresh, mutable copy of the default tuning so the debug GUI
 * can tweak values at runtime without touching the imported JSON module.
 */
export function loadTuning(): Tuning {
  const tuning: Tuning = structuredClone(tuningJson);
  return tuning;
}

export function loadWeapons(): Record<WeaponId, WeaponDef> {
  return structuredClone(weaponsJson) as Record<WeaponId, WeaponDef>;
}

export function loadEnemies(): GameData['enemies'] {
  return structuredClone(enemiesJson) as GameData['enemies'];
}

export function loadBarrels(): BarrelData {
  return structuredClone(barrelsJson);
}

export function loadGameData(): GameData {
  return {
    tuning: loadTuning(),
    weapons: loadWeapons(),
    enemies: loadEnemies(),
    barrels: loadBarrels(),
    meta: structuredClone(metaJson),
  };
}
