import { GameEvent } from '../core/EventQueue';
import type { Game } from '../core/Game';
import { segmentHitsCircle, steerToward, type Dir2 } from '../logic/combat';
import { ENEMY_KINDS } from '../entities/Zombies';
import { damageGate, gateAbsorbsBullets } from './GateSystem';

const DEG = Math.PI / 180;

/**
 * Moves bullets, applies light homing toward their target (max 90°/s, PRD 3),
 * and resolves hits with a swept segment test against zombies from the grid.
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

  constructor(private readonly game: Game) {}

  update(dt: number): void {
    const game = this.game;
    const bullets = game.bullets;
    const zombies = game.zombies;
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
      if (life <= 0) {
        bullets.kill(i);
        continue;
      }

      // Homing toward the original target while it is still the same zombie.
      const t = bullets.target[i] ?? -1;
      this.dir.x = bullets.dx[i] ?? 0;
      this.dir.z = bullets.dz[i] ?? -1;
      if (t >= 0) {
        if (zombies.alive[t] === 1 && zombies.gen[t] === bullets.targetGen[i]) {
          steerToward(this.dir, x, z, zombies.x[t] ?? 0, zombies.z[t] ?? 0, maxTurn);
          bullets.dx[i] = this.dir.x;
          bullets.dz[i] = this.dir.z;
        } else {
          bullets.target[i] = -1;
        }
      }

      const nx = x + this.dir.x * step;
      const nz = z + this.dir.z * step;
      bullets.x[i] = nx;
      bullets.z[i] = nz;

      // Gates first: a raisable gate panel in the bullet's path absorbs it.
      if (this.hitGate(x, z, nx, nz, bullets.damage[i] ?? 0)) {
        bullets.kill(i);
        continue;
      }

      this.b = i;
      this.x0 = x;
      this.z0 = z;
      this.x1 = nx;
      this.z1 = nz;
      this.hit = -1;
      game.grid.queryRect(
        Math.min(x, nx) - reach,
        Math.min(z, nz) - reach,
        Math.max(x, nx) + reach,
        Math.max(z, nz) + reach,
        this.visit,
      );
      if (this.hit < 0) continue;

      this.damageZombie(this.hit, bullets.damage[i] ?? 0, bullets.knockback[i] ?? 0);
      bullets.lastHit[i] = this.hit;
      const pierce = bullets.pierce[i] ?? 0;
      if (pierce > 0) {
        bullets.pierce[i] = pierce - 1;
        bullets.target[i] = -1; // fly on straight after piercing
      } else {
        bullets.kill(i);
      }
    }
  }

  /** Swept test of the segment against every raisable gate plane (there are only a few). */
  private hitGate(x0: number, z0: number, x1: number, z1: number, damage: number): boolean {
    const list = this.game.gates.list;
    for (let k = 0; k < list.length; k++) {
      const g = list[k];
      if (!g || !gateAbsorbsBullets(g)) continue;
      // Gates move during the gate step; compare against where the panel is now.
      const gz = g.z;
      if ((z0 - gz) * (z1 - gz) > 0) continue; // did not cross the plane
      const t = z0 === z1 ? 0 : (gz - z0) / (z1 - z0);
      const cx = x0 + (x1 - x0) * t;
      if (cx < g.x0 || cx > g.x1) continue;
      damageGate(this.game, g, damage);
      this.game.events.push(GameEvent.BulletHit, cx, gz, damage);
      return true;
    }
    return false;
  }

  private readonly visit = (j: number): boolean => {
    const zombies = this.game.zombies;
    if (zombies.alive[j] !== 1 || this.game.bullets.lastHit[this.b] === j) return true;
    const r = (zombies.radius[j] ?? 0) + this.game.tuning.combat.bulletRadius;
    if (segmentHitsCircle(this.x0, this.z0, this.x1, this.z1, zombies.x[j] ?? 0, zombies.z[j] ?? 0, r)) {
      this.hit = j;
      return false; // stop the query
    }
    return true;
  };

  private damageZombie(j: number, damage: number, knockback: number): void {
    const game = this.game;
    const zombies = game.zombies;
    const kind = ENEMY_KINDS[zombies.kind[j] ?? 0] ?? 'walker';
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
    }
  }
}
