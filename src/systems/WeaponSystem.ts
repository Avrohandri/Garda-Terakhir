import type { Game } from '../core/Game';
import { TargetKind } from './TargetingSystem';
import { soldiersPerVisible, visibleSoldierCount } from '../logic/formation';
import { ENEMY_KINDS } from '../entities/Zombies';

const DEG = Math.PI / 180;
/** Bullets leave the gun muzzle: this far in front of the soldier and to the right (rifle on the right shoulder). */
const MUZZLE_FORWARD = 0.86;
const MUZZLE_SIDE = 0.07;
/** Random aim error per shot (± degrees), so a volley looks like people shooting, not lasers. */
const AIM_JITTER_DEG = 1.5;
/** Never fire more than this many shots per soldier in one tick (no bursts after stalls). */
const MAX_SHOTS_PER_TICK = 2;

/**
 * Every visible soldier fires automatically at `fireRate × rateMult` (PRD 3).
 * When N > 60, each drawn soldier stands for N/60 soldiers, so its damage is
 * multiplied by that factor (PRD 4.1). Fire timers are staggered per soldier.
 */
export function updateWeapons(game: Game, dt: number): void {
  const s = game.state;
  const weapon = game.data.weapons[s.weaponId];
  const combat = game.tuning.combat;
  const maxVisible = game.tuning.squad.maxVisibleSoldiers;
  const visible = visibleSoldierCount(s.squadCount, maxVisible);
  const perVisible = soldiersPerVisible(s.squadCount, maxVisible);
  const interval = 1 / (weapon.fireRate * s.rateMult);
  const damage = weapon.damage * s.dmgMult * perVisible;
  const life = (weapon.range / combat.bulletSpeed) * 1.15;
  const cd = game.cooldowns;

  for (let i = 0; i < visible; i++) {
    const slot = game.formation[i];
    if (!slot) continue;
    let t = (cd[i] ?? 0) - dt;
    if (t < -interval) t = 0; // soldier was idle (e.g. just joined): no catch-up burst
    let shots = 0;
    while (t <= 0 && shots < MAX_SHOTS_PER_TICK) {
      fire(game, s.squadX + slot.x + MUZZLE_SIDE, slot.z - MUZZLE_FORWARD, damage, life);
      t += interval;
      shots++;
    }
    cd[i] = t;
  }
}

function fire(game: Game, sx: number, sz: number, damage: number, life: number): void {
  const s = game.state;
  const weapon = game.data.weapons[s.weaponId];
  const combat = game.tuning.combat;
  const t = game.targeting;
  const found = t.find(sx, sz, weapon.range, combat.targetConeDeg);
  const target = found ? t.index : -1;
  const targetGen =
    t.kind === TargetKind.Zombie
      ? game.zombies.gen[t.index]
      : t.kind === TargetKind.Barrel
        ? game.barrels.list[t.index]?.gen
        : game.boss.gen;

  // Soldiers shoot almost straight ahead (the user's choice): the aim turns only `aimAssist`
  // (10%) of the way toward where the target will be when the bullet arrives, and the bullet
  // then curves very gently (homingDegPerSec). Positioning decides what gets hit.
  let aim = 0;
  if (found) {
    const lead = (Math.hypot(t.aimX - sx, t.aimZ - sz) / combat.bulletSpeed) * targetSpeed(game, t.kind, t.index);
    aim = Math.atan2(t.aimX - sx, -(t.aimZ + lead - sz)) * combat.aimAssist;
  }
  aim += (game.rng() * 2 - 1) * AIM_JITTER_DEG * DEG;
  s.shots++;

  const pellets = Math.max(1, weapon.pellets);
  for (let p = 0; p < pellets; p++) {
    const offset = pellets === 1 ? 0 : (p / (pellets - 1) - 0.5) * weapon.spreadDeg * DEG;
    const a = aim + offset;
    const b = game.bullets.spawn(sx, sz, Math.sin(a), -Math.cos(a), damage, life, weapon.pierce, weapon.knockback);
    if (b >= 0 && target >= 0 && pellets === 1) {
      game.bullets.target[b] = target;
      game.bullets.targetKind[b] = t.kind;
      game.bullets.targetGen[b] = targetGen ?? 0;
    }
  }
}

/** How fast a target closes in along +Z (m/s), for leading the shot. */
function targetSpeed(game: Game, kind: number, index: number): number {
  if (kind === TargetKind.Zombie) {
    const def = game.data.enemies.types[ENEMY_KINDS[game.zombies.kind[index] ?? 0] ?? 'pocong'];
    return game.scrollSpeed + def.speed;
  }
  return kind === TargetKind.Barrel ? game.scrollSpeed : 0;
}
