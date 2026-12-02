import { GameEvent } from '../core/EventQueue';
import type { Game } from '../core/Game';
import { ENEMY_KINDS } from '../entities/Zombies';
import { SOLDIER_RADIUS, visibleSoldierCount } from '../logic/formation';

/** Zombies only start drifting sideways toward the squad inside this distance. */
const SEEK_DISTANCE = 14;

/**
 * Moves zombies toward the camera at scrollSpeed + their own speed (PRD 3),
 * nudges them sideways toward the squad when close, and removes those that
 * walked past the squad.
 */
export function updateEnemies(game: Game, dt: number): void {
  const zombies = game.zombies;
  const s = game.state;
  const scroll = game.tuning.world.scrollSpeed;
  const despawnZ = game.tuning.world.despawnBehind;
  const roadHalf = game.tuning.world.roadWidth / 2;

  for (let i = 0; i < zombies.highWater; i++) {
    if (zombies.alive[i] !== 1) continue;
    const def = game.data.enemies.types[ENEMY_KINDS[zombies.kind[i] ?? 0] ?? 'walker'];
    const x = zombies.x[i] ?? 0;
    const z = zombies.z[i] ?? 0;
    zombies.prevX[i] = x;
    zombies.prevZ[i] = z;

    const nz = z + (scroll + def.speed) * dt;
    let nx = x;
    if (nz > -SEEK_DISTANCE && nz < 0) {
      const dx = s.squadX - x;
      const maxStep = def.seekSpeed * dt;
      nx += dx > maxStep ? maxStep : dx < -maxStep ? -maxStep : dx;
    }
    const r = zombies.radius[i] ?? 0;
    zombies.x[i] = Math.max(-roadHalf + r, Math.min(roadHalf - r, nx));
    zombies.z[i] = nz;

    if (nz > despawnZ) zombies.kill(i);
  }
}

/**
 * Zombie touches any soldier → the zombie dies and the squad loses
 * `contactDamage` soldiers (PRD 3). N = 0 → Lose.
 */
export function resolveSquadContacts(game: Game): void {
  const zombies = game.zombies;
  const s = game.state;
  const visible = visibleSoldierCount(s.squadCount, game.tuning.squad.maxVisibleSoldiers);
  if (visible === 0) return;

  // Formation depth along Z, to skip zombies that are nowhere near.
  let minZ = 0;
  let maxZ = 0;
  for (let k = 0; k < visible; k++) {
    const slot = game.formation[k];
    if (!slot) continue;
    if (slot.z < minZ) minZ = slot.z;
    if (slot.z > maxZ) maxZ = slot.z;
  }

  for (let i = 0; i < zombies.highWater; i++) {
    if (zombies.alive[i] !== 1) continue;
    const zx = zombies.x[i] ?? 0;
    const zz = zombies.z[i] ?? 0;
    const reach = (zombies.radius[i] ?? 0) + SOLDIER_RADIUS;
    if (zz < minZ - reach || zz > maxZ + reach) continue;

    let touching = false;
    for (let k = 0; k < visible && !touching; k++) {
      const slot = game.formation[k];
      if (!slot) continue;
      const dx = s.squadX + slot.x - zx;
      const dz = slot.z - zz;
      touching = dx * dx + dz * dz <= reach * reach;
    }
    if (!touching) continue;

    const def = game.data.enemies.types[ENEMY_KINDS[zombies.kind[i] ?? 0] ?? 'walker'];
    const lost = Math.min(s.squadCount, def.contactDamage);
    s.squadCount -= lost;
    game.events.push(GameEvent.ZombieContact, zx, zz, lost);
    zombies.kill(i);
    if (s.squadCount <= 0) return;
  }
}
