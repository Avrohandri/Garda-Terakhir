import { GameEvent } from '../core/EventQueue';
import { bossIndexForLevel } from '../data';
import type { Game } from '../core/Game';
import { approach } from '../logic/movement';
import { levelStars, starBonus } from '../logic/economy';
import { SOLDIER_RADIUS, visibleSoldierCount } from '../logic/formation';

/** Stops the road and sends the boss charging in (PRD 3: boss arena). */
export function spawnBoss(game: Game, hp: number, canEnrage: boolean): void {
  const b = game.boss;
  b.active = true;
  b.kind = bossIndexForLevel(game.state.level, game.data.enemies.bosses.length);
  b.gen++;
  b.x = b.prevX = 0;
  b.z = b.prevZ = game.data.enemies.boss.spawnZ;
  b.hp = b.maxHp = hp;
  b.attackTimer = 0.5;
  b.canEnrage = canEnrage;
  b.enraged = false;
  b.lastHit = b.lastAttack = -1;
  if (game.phase.can('BossFight')) game.phase.transition('BossFight');
}

export function damageBoss(game: Game, damage: number): void {
  const b = game.boss;
  if (!b.active) return;
  b.hp -= damage;
  b.lastHit = game.state.time;
  if (b.canEnrage && b.hp < b.maxHp * game.data.enemies.boss.enrageBelow) b.enraged = true;
  if (b.hp > 0) return;

  b.active = false;
  const s = game.state;
  s.kills++;
  s.stars = levelStars(s.squadCount, s.peakSquad);
  s.coins += game.data.enemies.boss.coin + starBonus(s.stars, game.data.enemies.boss.starCoin);
  game.events.push(GameEvent.BossKilled, b.x, b.z);
  // Whatever is left of the horde drops with its boss (no extra coins).
  const z = game.zombies;
  for (let i = 0; i < z.highWater; i++) {
    if (z.alive[i] !== 1) continue;
    game.events.push(GameEvent.ZombieKilled, z.x[i] ?? 0, z.z[i] ?? 0, z.kind[i] ?? 0);
    z.kill(i);
  }
  if (game.phase.can('Win')) game.phase.transition('Win');
}

/** Charges in, then closes slowly and hits the squad whenever it is in reach. */
export function updateBoss(game: Game, dt: number): void {
  const b = game.boss;
  if (!b.active) return;
  const cfg = game.data.enemies.boss;
  const s = game.state;
  b.prevX = b.x;
  b.prevZ = b.z;

  if (b.z < cfg.holdZ) {
    b.z = Math.min(cfg.holdZ, b.z + cfg.entranceSpeed * dt);
    return;
  }

  const rage = b.enraged ? cfg.enrageFactor : 1;
  b.x = approach(b.x, s.squadX, 0.8 * rage, dt);
  if (!inReach(game)) {
    b.z = Math.min(0, b.z + cfg.speed * rage * dt);
    return;
  }
  b.attackTimer -= dt * rage;
  if (b.attackTimer > 0) return;
  b.attackTimer += cfg.hitInterval;
  b.lastAttack = s.time;
  const lost = Math.min(s.squadCount, game.data.enemies.bosses[b.kind]?.hitDamage ?? 5);
  s.squadCount -= lost;
  game.events.push(GameEvent.BossAttack, b.x, b.z, lost);
}

function inReach(game: Game): boolean {
  const b = game.boss;
  const s = game.state;
  const reach = game.data.enemies.boss.radius + SOLDIER_RADIUS + 0.4;
  const visible = visibleSoldierCount(s.squadCount, game.tuning.squad.maxVisibleSoldiers);
  for (let k = 0; k < visible; k++) {
    const slot = game.formation[k];
    if (slot && Math.hypot(s.squadX + slot.x - b.x, slot.z - b.z) <= reach) return true;
  }
  return false;
}
