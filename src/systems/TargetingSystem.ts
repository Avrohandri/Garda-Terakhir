import type { SpatialGrid } from '../core/SpatialGrid';
import type { Zombies } from '../entities/Zombies';
import { inTargetCone } from '../logic/combat';

/**
 * Finds the nearest live zombie inside a shooter's range and ±cone (PRD 3).
 * Uses the spatial grid; the visitor is bound once so queries never allocate.
 */
export class Targeting {
  private sx = 0;
  private sz = 0;
  private range = 0;
  private cone = 0;
  private best = -1;
  private bestDistSq = Infinity;
  private readonly tanCone: { deg: number; tan: number } = { deg: -1, tan: 0 };

  constructor(
    private readonly grid: SpatialGrid,
    private readonly zombies: Zombies,
  ) {}

  /** Returns the zombie slot to shoot, or −1 if nothing is in the cone. */
  find(sx: number, sz: number, range: number, coneDeg: number): number {
    this.sx = sx;
    this.sz = sz;
    this.range = range;
    this.cone = coneDeg;
    this.best = -1;
    this.bestDistSq = Infinity;
    if (this.tanCone.deg !== coneDeg) {
      this.tanCone.deg = coneDeg;
      this.tanCone.tan = Math.tan((coneDeg * Math.PI) / 180);
    }
    const halfWidth = range * this.tanCone.tan;
    this.grid.queryRect(sx - halfWidth, sz - range, sx + halfWidth, sz, this.visit);
    return this.best;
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
      this.best = i;
    }
  };
}
