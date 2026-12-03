import type { SpatialGrid } from '../core/SpatialGrid';
import type { Barrels } from '../entities/Barrels';
import type { Boss } from '../entities/Boss';
import type { Zombies } from '../entities/Zombies';
import { inTargetCone } from '../logic/combat';

export const TargetKind = { None: 0, Zombie: 1, Barrel: 2, Boss: 3 } as const;
export type TargetKind = (typeof TargetKind)[keyof typeof TargetKind];

/**
 * Finds the nearest shootable thing — zombie, barrel or boss — inside a shooter's
 * range and ±cone (PRD 3). Gates are never targets: bullets pass through them.
 * Results are left in public fields (kind, index, aimX, aimZ) so a query
 * never allocates.
 */
export class Targeting {
  kind: TargetKind = TargetKind.None;
  index = -1;
  aimX = 0;
  aimZ = 0;

  private sx = 0;
  private sz = 0;
  private range = 0;
  private cone = 0;
  private bestDistSq = Infinity;
  private tanDeg = -1;
  private tan = 0;

  constructor(
    private readonly grid: SpatialGrid,
    private readonly zombies: Zombies,
    private readonly barrels: Barrels,
    private readonly boss: Boss,
    private readonly bossRadius: number,
  ) {}

  /** Returns true if something was found; read kind / index / aimX / aimZ. */
  find(sx: number, sz: number, range: number, coneDeg: number): boolean {
    this.sx = sx;
    this.sz = sz;
    this.range = range;
    this.cone = coneDeg;
    this.kind = TargetKind.None;
    this.index = -1;
    this.bestDistSq = Infinity;
    if (this.tanDeg !== coneDeg) {
      this.tanDeg = coneDeg;
      this.tan = Math.tan((coneDeg * Math.PI) / 180);
    }
    const halfWidth = range * this.tan;
    this.grid.queryRect(sx - halfWidth, sz - range, sx + halfWidth, sz, this.visit);

    // Barrels are few, so a plain loop is cheaper than gridding them.
    const list = this.barrels.list;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b?.active) this.consider(TargetKind.Barrel, i, b.x, b.z, b.radius);
    }
    if (this.boss.active) this.consider(TargetKind.Boss, 0, this.boss.x, this.boss.z, this.bossRadius);
    return this.kind !== TargetKind.None;
  }

  /** Big targets compete by distance to their surface, so a wide one is "near" as soon as its edge is. */
  private consider(kind: TargetKind, index: number, x: number, z: number, radius: number): void {
    if (!inTargetCone(this.sx, this.sz, x, z, this.range + radius, this.cone)) return;
    const surface = Math.max(0, Math.hypot(x - this.sx, z - this.sz) - radius);
    const d = surface * surface;
    if (d >= this.bestDistSq) return;
    this.bestDistSq = d;
    this.kind = kind;
    this.index = index;
    this.aimX = x;
    this.aimZ = z;
  }

  private readonly visit = (i: number): void => {
    const z = this.zombies;
    if (z.alive[i] !== 1) return;
    const tx = z.x[i] ?? 0;
    const tz = z.z[i] ?? 0;
    if (!inTargetCone(this.sx, this.sz, tx, tz, this.range, this.cone)) return;
    const dx = tx - this.sx;
    const dz = tz - this.sz;
    const d = dx * dx + dz * dz;
    if (d < this.bestDistSq) {
      this.bestDistSq = d;
      this.kind = TargetKind.Zombie;
      this.index = i;
      this.aimX = tx;
      this.aimZ = tz;
    }
  };
}
