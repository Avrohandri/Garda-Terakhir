import type { Game } from '../core/Game';
import type { EnemyId } from '../data';
import { enemyHpForLevel } from '../logic/combat';
import { ENEMY_KINDS } from '../entities/Zombies';
import type { GateSpec } from '../logic/gateMath';
import { spawnGatePair } from './GateSystem';

/** Spawns one enemy; returns its slot or −1 if the pool is full. */
export function spawnEnemy(game: Game, kind: EnemyId, x: number, z: number): number {
  const def = game.data.enemies.types[kind];
  const hp = enemyHpForLevel(def.hp, game.state.level, game.data.enemies.hpScalePerLevel);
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
    if (spawnEnemy(game, kind, clampedX, z) >= 0) spawned++;
  }
  return spawned;
}

/**
 * Temporary random waves (until the M5 LevelRunner): every `hordeInterval`
 * seconds either a Walker cluster in a random lane or a gate pair (one helpful,
 * one harmful, sometimes shootable). Horde size grows with N so the sandbox
 * stays interesting when N is raised from the debug GUI.
 */
export function updateSandbox(game: Game, dt: number): void {
  const cfg = game.tuning.sandbox;
  if (!cfg.enabled) return;
  game.sandboxTimer -= dt;
  if (game.sandboxTimer > 0) return;
  game.sandboxTimer = cfg.hordeInterval;

  if (game.rng() < cfg.gateChance) {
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
  spawnHorde(game, 'walker', count, lane, cfg.spawnZ, count > 12 ? 6 : 4);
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
  return { kind: 'squad', op: 'add', value: 2 + Math.floor(game.rng() * 7), shootable: game.rng() < 0.5 };
}

function randomBadGate(game: Game): GateSpec {
  if (game.rng() < 0.2) return { kind: 'squad', op: 'div', value: 2 };
  return { kind: 'squad', op: 'add', value: -(2 + Math.floor(game.rng() * 6)), shootable: game.rng() < 0.8 };
}
