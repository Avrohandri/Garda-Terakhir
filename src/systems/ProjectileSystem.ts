import { GameEvent } from '../core/EventQueue';
import type { Game } from '../core/Game';
import { segmentHitsCircle, steerToward, type Dir2 } from '../logic/combat';
import { ENEMY_KINDS } from '../entities/Zombies';
import { damageBarrel } from './BarrelSystem';
import { damageBoss } from './BossSystem';
import { TargetKind } from './TargetingSystem';

const DEG = Math.PI / 180;

/**
 * Moves bullets (gentle homing at tuning.combat.homingDegPerSec, 9°/s: shots stay almost straight),
 * and resolves hits with a swept segment test against zombies (via the grid)
 * and barrels. Gates are ignored: bullets fly straight through them.
 * Bound visitor + scratch fields: no allocation per bullet.
 */
export class ProjectileSystem {
  private readonly dir: Dir2 = { x: 0, z: -1 };
  // Current bullet being resolved (read by the grid visitor).
  private b = -1;
  private x0 = 0;
  private z0 = 0;
  private x1 = 0;
  private z1 = 0;
  private hit = -1;
  private hitDistSq = Infinity;

  constructor(private readonly game: Game) {}

  update(dt: number): void {
    const game = this.game;
    const bullets = game.bullets;
    const combat = game.tuning.combat;
    const step = combat.bulletSpeed * dt;
    const maxTurn = combat.homingDegPerSec * DEG * dt;
    const reach = combat.bulletRadius + 0.7; // bullet radius + largest zombie radius

    for (let i = 0; i < bullets.highWater; i++) {
      if (bullets.alive[i] !== 1) continue;
      const x = bullets.x[i] ?? 0;
      const z = bullets.z[i] ?? 0;
      bullets.prevX[i] = x;
      bullets.prevZ[i] = z;

      const life = (bullets.life[i] ?? 0) - dt;
      bullets.life[i] = life;
      bullets.age[i] = (bullets.age[i] ?? 0) + dt;
      if (life <= 0) {
        bullets.kill(i);
        continue;
      }

      this.dir.x = bullets.dx[i] ?? 0;
      this.dir.z = bullets.dz[i] ?? -1;
      this.home(i, x, z, maxTurn);

      const nx = x + this.dir.x * step;
      const nz = z + this.dir.z * step;
      bullets.x[i] = nx;
      bullets.z[i] = nz;

      // Zombies (grid) — keeps the hit closest to the segment start.
      this.b = i;
      this.x0 = x;
      this.z0 = z;
      this.x1 = nx;
      this.z1 = nz;
      this.hit = -1;
      this.hitDistSq = Infinity;
      game.grid.queryRect(
        Math.min(x, nx) - reach,
        Math.min(z, nz) - reach,
        Math.max(x, nx) + reach,
        Math.max(z, nz) + reach,
        this.visit,
      );
      const zombieHit = this.hit;
      const zombieDist = this.hitDistSq;

      // Barrels (few: plain loop).
      const barrelHit = this.findBarrelHit(x, z, nx, nz);
      const boss = game.boss;
      if (zombieHit < 0 && barrelHit < 0) {
        const r = game.data.enemies.boss.radius + combat.bulletRadius;
        if (!boss.active || !segmentHitsCircle(x, z, nx, nz, boss.x, boss.z, r)) continue;
        game.events.push(GameEvent.BulletHit, nx, nz, bullets.damage[i] ?? 0);
        damageBoss(game, bullets.damage[i] ?? 0);
        bullets.kill(i); // the boss stops even piercing bullets
        continue;
      }

      const hitBarrel = barrelHit >= 0 && (zombieHit < 0 || this.hitDistSq < zombieDist);
      const damage = bullets.damage[i] ?? 0;
      if (hitBarrel) {
        const bar = game.barrels.list[barrelHit];
        game.events.push(GameEvent.BulletHit, bar?.x ?? nx, bar?.z ?? nz, damage);
        damageBarrel(game, barrelHit, damage);
        bullets.lastHit[i] = -2 - barrelHit; // negative ids mark barrels
      } else {
        const zx = game.zombies.x[zombieHit] ?? nx;
        const zz = game.zombies.z[zombieHit] ?? nz;
        const leftover = this.damageZombie(zombieHit, damage, bullets.knockback[i] ?? 0);
        bullets.lastHit[i] = zombieHit;
        // Overkill carries on: a shot that kills a weak ghost keeps flying with the damage it
        // had left, so one bullet can mow through a packed horde (without using up a pierce).
        if (leftover > 0 && combat.overkillCarry) {
          bullets.damage[i] = leftover;
          bullets.x[i] = zx; // resume from the kill, so the ghost right behind is not skipped
          bullets.z[i] = zz;
          bullets.target[i] = -1;
          continue;
        }
      }
      const pierce = bullets.pierce[i] ?? 0;
      if (pierce > 0) {
        bullets.pierce[i] = pierce - 1;
        bullets.target[i] = -1; // fly on straight after piercing
      } else {
        bullets.kill(i);
      }
    }
  }

  /** Steers toward the bullet's target while it still exists (zombie generation must match). */
  private home(i: number, x: number, z: number, maxTurn: number): void {
    const game = this.game;
    const bullets = game.bullets;
    const t = bullets.target[i] ?? -1;
    if (t < 0) return;
    let tx: number;
    let tz: number;
    let valid: boolean;
    if (bullets.targetKind[i] === TargetKind.Zombie) {
      const z2 = game.zombies;
      valid = z2.alive[t] === 1 && z2.gen[t] === bullets.targetGen[i];
      tx = z2.x[t] ?? 0;
      tz = z2.z[t] ?? 0;
    } else if (bullets.targetKind[i] === TargetKind.Barrel) {
      const bar = game.barrels.list[t];
      valid = !!bar && bar.active && bar.gen === bullets.targetGen[i];
      tx = bar?.x ?? 0;
      tz = bar?.z ?? 0;
    } else {
      valid = game.boss.active && game.boss.gen === bullets.targetGen[i];
      tx = game.boss.x;
      tz = game.boss.z;
    }
    if (!valid) {
      bullets.target[i] = -1;
      return;
    }
    steerToward(this.dir, x, z, tx, tz, maxTurn);
    bullets.dx[i] = this.dir.x;
    bullets.dz[i] = this.dir.z;
  }

  /** Returns the barrel slot hit by the segment (nearest to its start), or −1. Sets hitDistSq. */
  private findBarrelHit(x0: number, z0: number, x1: number, z1: number): number {
    const list = this.game.barrels.list;
    const br = this.game.tuning.combat.bulletRadius;
    const last = this.game.bullets.lastHit[this.b] ?? -1;
    let best = -1;
    let bestD = Infinity;
    for (let k = 0; k < list.length; k++) {
      const bar = list[k];
      if (!bar || !bar.active || last === -2 - k) continue;
      if (!segmentHitsCircle(x0, z0, x1, z1, bar.x, bar.z, bar.radius + br)) continue;
      const d = (bar.x - x0) ** 2 + (bar.z - z0) ** 2;
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    if (best >= 0) this.hitDistSq = bestD;
    return best;
  }

  private readonly visit = (j: number): void => {
    const zombies = this.game.zombies;
    if (zombies.alive[j] !== 1 || this.game.bullets.lastHit[this.b] === j) return;
    const zx = zombies.x[j] ?? 0;
    const zz = zombies.z[j] ?? 0;
    const r = (zombies.radius[j] ?? 0) + this.game.tuning.combat.bulletRadius;
    if (!segmentHitsCircle(this.x0, this.z0, this.x1, this.z1, zx, zz, r)) return;
    const d = (zx - this.x0) ** 2 + (zz - this.z0) ** 2;
    if (d < this.hitDistSq) {
      this.hitDistSq = d;
      this.hit = j;
    }
  };

  /** Returns the damage left over when the hit kills (0 if the ghost survives). */
  private damageZombie(j: number, damage: number, knockback: number): number {
    const game = this.game;
    const zombies = game.zombies;
    const kind = ENEMY_KINDS[zombies.kind[j] ?? 0] ?? 'pocong';
    const def = game.data.enemies.types[kind];
    const hp = (zombies.hp[j] ?? 0) - damage;
    zombies.hp[j] = hp;
    zombies.lastHit[j] = game.state.time;
    game.events.push(GameEvent.BulletHit, zombies.x[j] ?? 0, zombies.z[j] ?? 0, damage);
    if (knockback > 0 && !def.knockbackImmune) zombies.z[j] = (zombies.z[j] ?? 0) - knockback;
    if (hp <= 0) {
      game.events.push(GameEvent.ZombieKilled, zombies.x[j] ?? 0, zombies.z[j] ?? 0, zombies.kind[j] ?? 0);
      game.state.kills++;
      game.state.coins += def.coin;
      zombies.kill(j);
      return -hp;
    }
    return 0;
  }
}
