import type { SpatialGrid } from '../core/SpatialGrid';
import type { Gates } from '../entities/Gates';
import type { Zombies } from '../entities/Zombies';
import { inTargetCone } from '../logic/combat';
import { gateAbsorbsBullets } from './GateSystem';

export const TargetKind = { None: 0, Zombie: 1, Gate: 2 } as const;
export type TargetKind = (typeof TargetKind)[keyof typeof TargetKind];

/**
 * Finds the nearest shootable thing — zombie or raisable gate — inside a
 * shooter's range and ±cone (PRD 3). Results are left in public fields
 * (kind, index, aimX, aimZ) so a query never allocates.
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
    private readonly gates: Gates,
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

    // Gates: aim at the closest point of the panel.
    const list = this.gates.list;
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      if (!g || !gateAbsorbsBullets(g)) continue;
      const px = sx < g.x0 + 0.3 ? g.x0 + 0.3 : sx > g.x1 - 0.3 ? g.x1 - 0.3 : sx;
      const pz = g.z;
      if (!inTargetCone(sx, sz, px, pz, range, coneDeg)) continue;
      const dx = px - sx;
      const dz = pz - sz;
      const d = dx * dx + dz * dz;
      if (d < this.bestDistSq) {
        this.bestDistSq = d;
        this.kind = TargetKind.Gate;
        this.index = i;
        this.aimX = px;
        this.aimZ = pz;
      }
    }
    return this.kind !== TargetKind.None;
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
