import type { Game } from '../core/Game';
import type { EnemyId } from '../data';
import { enemyHpForLevel } from '../logic/combat';
import { ENEMY_KINDS } from '../entities/Zombies';
import type { WeaponId } from '../data';
import { computeDps } from '../logic/combat';
import type { GateSpec } from '../logic/gateMath';
import type { Reward } from '../logic/rewards';
import { spawnBarrel } from './BarrelSystem';
import { spawnGatePair } from './GateSystem';

/** Spawns one enemy; returns its slot or −1 if the pool is full. */
export function spawnEnemy(game: Game, kind: EnemyId, x: number, z: number, hpMult = 1): number {
  const def = game.data.enemies.types[kind];
  const hp = enemyHpForLevel(def.hp, game.state.level, game.data.enemies.hpScalePerLevel) * hpMult;
  return game.zombies.spawn(ENEMY_KINDS.indexOf(kind), def, hp, x, z, game.rng());
}

/**
 * Spawns `count` enemies in a loose cluster: rows of up to `perRow`, `spacing`
 * meters apart, with a little jitter so hordes do not look like a parade.
 * The cluster's front row sits at `frontZ` and extends toward −Z.
 */
export function spawnHorde(
  game: Game,
  kind: EnemyId,
  count: number,
  centerX: number,
  frontZ: number,
  perRow = 4,
  spacing = 0.95,
  jitter = 0.25,
  hpMult = 1,
): number {
  const half = game.tuning.world.roadWidth / 2 - 0.4;
  let spawned = 0;
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, count - row * perRow);
    const col = i % perRow;
    const x = centerX + (col - (inRow - 1) / 2) * spacing + (game.rng() - 0.5) * 2 * jitter;
    const z = frontZ - row * spacing + (game.rng() - 0.5) * 2 * jitter;
    const clampedX = Math.max(-half, Math.min(half, x));
    if (spawnEnemy(game, kind, clampedX, z, hpMult) >= 0) spawned++;
  }
  return spawned;
}

/**
 * Endless random waves for testing (`?sandbox`): every `hordeInterval`
 * seconds a Pocong cluster in a random lane, a gate pair (one helpful, one
 * harmful) or barrels with rewards. Horde size grows with N so the sandbox
 * stays interesting when N is raised from the debug GUI.
 */
export function updateSandbox(game: Game, dt: number): void {
  const cfg = game.tuning.sandbox;
  if (!cfg.enabled) return;
  game.sandboxTimer -= dt;
  if (game.sandboxTimer > 0) return;
  game.sandboxTimer = cfg.hordeInterval;

  const roll = game.rng();
  if (roll < cfg.barrelChance) {
    spawnSandboxBarrels(game, cfg.spawnZ);
    return;
  }
  if (roll < cfg.barrelChance + cfg.gateChance) {
    const good = randomGoodGate(game);
    const bad = randomBadGate(game);
    if (game.rng() < 0.5) spawnGatePair(game, cfg.spawnZ, good, bad);
    else spawnGatePair(game, cfg.spawnZ, bad, good);
    return;
  }

  const lanes = game.tuning.world.lanes;
  const lane = lanes[Math.floor(game.rng() * lanes.length)] ?? 0;
  const base = cfg.minCount + Math.floor(game.rng() * (cfg.maxCount - cfg.minCount + 1));
  const count = base + Math.floor(game.state.squadCount * 0.6);
  spawnHorde(game, 'pocong', count, lane, cfg.spawnZ, count > 12 ? 6 : 4);
}

function pick<T>(game: Game, items: readonly T[]): T {
  return items[Math.floor(game.rng() * items.length)] as T;
}

function randomGoodGate(game: Game): GateSpec {
  const r = game.rng();
  if (r < 0.15) return { kind: 'squad', op: 'mul', value: pick(game, [2, 2, 3]) };
  if (r < 0.25) {
    return game.rng() < 0.5 ? { kind: 'power', op: 'dmg', value: 20 } : { kind: 'power', op: 'rate', value: 1.5 };
  }
  return { kind: 'squad', op: 'add', value: 2 + Math.floor(game.rng() * 7) };
}

function randomBadGate(game: Game): GateSpec {
  if (game.rng() < 0.2) return { kind: 'squad', op: 'div', value: 2 };
  return { kind: 'squad', op: 'add', value: -(2 + Math.floor(game.rng() * 6)) };
}

/** Current squad DPS, used to give sandbox barrels a fair amount of HP. */
function squadDps(game: Game): number {
  const s = game.state;
  return Math.max(20, computeDps(s.squadCount, game.data.weapons[s.weaponId], s.dmgMult, s.rateMult));
}

/** The next weapon up from the current one, or null at the top tier. */
function nextWeapon(game: Game): WeaponId | null {
  const current = game.data.weapons[game.state.weaponId].tier;
  let best: WeaponId | null = null;
  for (const id of Object.keys(game.data.weapons) as WeaponId[]) {
    const tier = game.data.weapons[id].tier;
    if (tier > current && (best === null || tier < game.data.weapons[best].tier)) best = id;
  }
  return best;
}

function randomReward(game: Game): Reward {
  const r = game.rng();
  const next = nextWeapon(game);
  if (r < 0.45 && next) return { type: 'weapon', id: next };
  if (r < 0.8) return { type: 'soldiers', value: 3 + Math.floor(game.rng() * 6) };
  return game.rng() < 0.5 ? { type: 'power', op: 'dmg', value: 15 } : { type: 'power', op: 'rate', value: 1.2 };
}

/**
 * Either a row of 1–2 reward barrels, a Reward Stack beside a small horde
 * (PRD 5 split-lane pattern), or a Barricade blocking a lane.
 */
function spawnSandboxBarrels(game: Game, z: number): void {
  const dps = squadDps(game);
  const lanes = game.tuning.world.lanes;
  const r = game.rng();
  if (r < 0.55) {
    const count = game.rng() < 0.5 ? 1 : 2;
    const start = Math.floor(game.rng() * lanes.length);
    for (let k = 0; k < count; k++) {
      const lane = lanes[(start + k * 2) % lanes.length] ?? 0;
      const hp = Math.round(dps * (1.6 + game.rng() * 1.4));
      spawnBarrel(game, lane, z, { kind: 'barrel', hp, rewards: [randomReward(game)] });
    }
  } else if (r < 0.85) {
    const left = game.rng() < 0.5;
    const hp = Math.round(dps * (4 + game.rng() * 2));
    spawnBarrel(game, left ? -2.6 : 2.6, z, {
      kind: 'stack',
      hp,
      rewards: [randomReward(game), { type: 'soldiers', value: 4 + Math.floor(game.rng() * 4) }, randomReward(game)],
    });
    spawnHorde(game, 'pocong', 6 + Math.floor(game.state.squadCount * 0.4), left ? 2.4 : -2.4, z + 2, 4);
  } else {
    const lane = lanes[Math.floor(game.rng() * lanes.length)] ?? 0;
    spawnBarrel(game, lane, z, { kind: 'barricade', hp: Math.round(dps * 2.5), rewards: [] });
  }
}
