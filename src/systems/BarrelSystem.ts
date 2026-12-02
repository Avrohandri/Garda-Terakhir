import { GameEvent } from '../core/EventQueue';
import type { Game } from '../core/Game';
import type { BarrelSpec } from '../entities/Barrels';
import { SOLDIER_RADIUS, visibleSoldierCount } from '../logic/formation';
import { applyReward, rewardsEarned } from '../logic/rewards';

/** Spawns one barrel / Reward Stack / Tire Stack centered at (x, z). */
export function spawnBarrel(game: Game, x: number, z: number, spec: BarrelSpec): number {
  const radius = game.data.barrels.types[spec.kind].radius;
  const half = game.tuning.world.roadWidth / 2 - radius;
  return game.barrels.spawn(spec, radius, Math.max(-half, Math.min(half, x)), z);
}

/**
 * Bullet damage on a barrel. Rewards are paid only as HP thresholds are
 * crossed (one barrel = at 0 HP; Reward Stack = 66% / 33% / 0%, PRD 4.4).
 */
export function damageBarrel(game: Game, i: number, damage: number): void {
  const b = game.barrels.list[i];
  if (!b || !b.active) return;
  b.hp -= damage;
  b.lastHit = game.state.time;

  const earned = rewardsEarned(b.hp, b.maxHp, b.rewards.length);
  while (b.given < earned) {
    const reward = b.rewards[b.given];
    if (reward) {
      applyReward(
        game.state,
        reward,
        game.data.weapons,
        game.tuning.squad.maxSoldiers,
        game.data.barrels.duplicateWeaponDmgPct,
      );
      game.events.push(GameEvent.RewardGiven, b.x, b.z, i * 4 + b.given);
    }
    b.given++;
  }

  if (b.hp <= 0) {
    b.active = false;
    b.exit = 1;
    game.state.barrelsDestroyed++;
    game.events.push(GameEvent.BarrelDestroyed, b.x, b.z, i);
  }
}

/**
 * Scrolls barrels with the road. An unbroken barrel that reaches the squad
 * breaks without paying out and costs `contactDamage` soldiers (PRD 3: −2).
 */
export function updateBarrels(game: Game, dt: number): void {
  const s = game.state;
  const scroll = game.tuning.world.scrollSpeed * dt;
  const despawnZ = game.tuning.world.despawnBehind;
  const visible = visibleSoldierCount(s.squadCount, game.tuning.squad.maxVisibleSoldiers);

  for (let i = 0; i < game.barrels.list.length; i++) {
    const b = game.barrels.list[i];
    if (!b || !b.active) continue;
    b.prevZ = b.z;
    b.z += scroll;

    if (touchesSquad(game, b.x, b.z, b.radius, visible)) {
      const lost = Math.min(s.squadCount, game.data.barrels.contactDamage);
      s.squadCount -= lost;
      b.active = false;
      b.exit = 2;
      game.events.push(GameEvent.BarrelCrashed, b.x, b.z, lost);
      continue;
    }
    if (b.z - b.radius > despawnZ) {
      b.active = false;
      b.exit = 0;
    }
  }
}

function touchesSquad(game: Game, x: number, z: number, radius: number, visible: number): boolean {
  const reach = radius + SOLDIER_RADIUS;
  if (z < -4 - reach || z > 4 + reach) return false; // formation is at most ~±2.5 m deep
  const sx = game.state.squadX;
  for (let k = 0; k < visible; k++) {
    const slot = game.formation[k];
    if (!slot) continue;
    const dx = sx + slot.x - x;
    const dz = slot.z - z;
    if (dx * dx + dz * dz <= reach * reach) return true;
  }
  return false;
}
