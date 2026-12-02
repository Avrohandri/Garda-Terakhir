import { GameEvent } from '../core/EventQueue';
import type { Game } from '../core/Game';
import type { Gate } from '../entities/Gates';
import { applyPowerGate, applySquadGate, canBeRaised, shootGate, type GateSpec, type ShotResult } from '../logic/gateMath';

/** Spawns a left/right gate pair spanning the whole road. Returns [left, right] slots. */
export function spawnGatePair(game: Game, z: number, left: GateSpec, right: GateSpec): [number, number] {
  const half = game.tuning.world.roadWidth / 2;
  const max = game.tuning.gates.defaultMaxValue;
  const l = game.gates.spawn(left, -half, 0, z, max);
  const r = game.gates.spawn(right, 0, half, z, max);
  const lg = game.gates.list[l];
  const rg = game.gates.list[r];
  if (lg && rg) {
    lg.partner = r;
    rg.partner = l;
  }
  return [l, r];
}

/** Spawns one gate centered on `centerX` (PRD 4.3 single gate); the rest of the road stays open. */
export function spawnSingleGate(game: Game, z: number, centerX: number, spec: GateSpec, width?: number): number {
  const w = width ?? game.tuning.gates.singleWidth;
  const half = game.tuning.world.roadWidth / 2;
  const x0 = Math.max(-half, centerX - w / 2);
  const x1 = Math.min(half, centerX + w / 2);
  return game.gates.spawn(spec, x0, x1, z, game.tuning.gates.defaultMaxValue);
}

/**
 * Scrolls gates and applies a gate once when the squad center crosses its
 * plane inside the gate's width (PRD 3). Passing one gate of a pair removes
 * the other. Gates that scroll behind the camera are dropped.
 */
export function updateGates(game: Game, dt: number): void {
  const s = game.state;
  const scroll = game.tuning.world.scrollSpeed * dt;
  const despawnZ = game.tuning.world.despawnBehind;

  for (let i = 0; i < game.gates.list.length; i++) {
    const g = game.gates.list[i];
    if (!g || !g.active) continue;
    g.prevZ = g.z;
    g.z += scroll;

    // Squad center sits at z = 0; the gate plane crossed it this tick.
    if (g.prevZ < 0 && g.z >= 0 && isInside(g, s.squadX)) {
      passGate(game, i, g);
      continue;
    }
    if (g.z > despawnZ) {
      g.active = false;
      g.exit = 0;
    }
  }
}

/** Pair halves meet at x = 0: the left gate owns x < 0, the right gate x ≥ 0. */
function isInside(g: Gate, x: number): boolean {
  if (g.partner >= 0) return g.x1 <= 0 ? x < 0 : x >= 0;
  return x >= g.x0 && x <= g.x1;
}

function passGate(game: Game, i: number, g: Gate): void {
  const s = game.state;
  const before = s.squadCount;
  if (g.kind === 'squad') {
    s.squadCount = applySquadGate(s.squadCount, g.op, g.value, game.tuning.squad.maxSoldiers);
  } else {
    applyPowerGate(s, g.op, g.value);
  }
  g.active = false;
  g.exit = 1;
  game.events.push(GameEvent.GatePassed, (g.x0 + g.x1) / 2, 0, s.squadCount - before);
  s.gatesPassed++;

  const p = g.partner >= 0 ? game.gates.list[g.partner] : undefined;
  if (p && p.active) {
    p.active = false;
    p.exit = 2;
  }
  void i;
}

const shot: ShotResult = { value: 0, accum: 0, flipped: false };

/** Bullet damage on a shootable gate (called by the projectile system). */
export function damageGate(game: Game, g: Gate, damage: number): void {
  const result = shootGate(shot, g.value, g.accum, damage, game.tuning.gates.stepHP, g.maxValue);
  g.value = result.value;
  g.accum = result.accum;
  g.lastHit = game.state.time;
  if (result.flipped) {
    g.flipTime = game.state.time;
    game.events.push(GameEvent.GateFlipped, (g.x0 + g.x1) / 2, g.z, g.value);
  }
}

/** Does this gate currently stop bullets? Only while shooting can still raise it. */
export function gateAbsorbsBullets(g: Gate): boolean {
  return g.active && canBeRaised(g, g.maxValue);
}
