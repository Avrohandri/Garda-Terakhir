import enemiesJson from './enemies.json';
import tuningJson from './tuning.json';
import weaponsJson from './weapons.json';
import type { CameraConfig } from '../logic/camera';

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
    /** Damage per +1 on a shootable gate (PRD 4.3: 15). */
    stepHP: number;
    /** maxValue for shootable gates that do not set one. */
    defaultMaxValue: number;
    /** Width of a single (one-lane) gate, meters. */
    singleWidth: number;
    capacity: number;
  };
  camera: CameraConfig;
  combat: {
    maxZombies: number;
    maxBullets: number;
    /** Spatial hash cell size, meters (PRD 7: 2 m). */
    gridCell: number;
    /** Half-angle of the targeting cone in front of each soldier (PRD 3: ±25°). */
    targetConeDeg: number;
    bulletSpeed: number;
    /** Max homing turn rate (PRD 3: 90°/s). */
    homingDegPerSec: number;
    bulletRadius: number;
    muzzleHeight: number;
  };
  /** Temporary random hordes until the LevelRunner exists (M5). */
  sandbox: {
    enabled: boolean;
    hordeInterval: number;
    minCount: number;
    maxCount: number;
    spawnZ: number;
    /** Share of sandbox waves that are gate pairs instead of hordes. */
    gateChance: number;
  };
}

export type WeaponId = keyof typeof weaponsJson;
export type SkinId = 'blue' | 'tan' | 'green';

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
  coin: number;
  radius: number;
  /** Lateral m/s toward the squad once close. */
  seekSpeed: number;
  knockbackImmune: boolean;
}

export interface GameData {
  tuning: Tuning;
  weapons: Record<WeaponId, WeaponDef>;
  enemies: { hpScalePerLevel: number; types: Record<EnemyId, EnemyDef> };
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
  return structuredClone(enemiesJson);
}

export function loadGameData(): GameData {
  return { tuning: loadTuning(), weapons: loadWeapons(), enemies: loadEnemies() };
}
