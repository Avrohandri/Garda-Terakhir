/**
 * Uniform spatial hash grid over the XZ plane (PRD 7: cells of 2 m), rebuilt
 * every tick with a counting sort into flat typed arrays: no allocation after
 * construction. Positions outside the bounds are clamped into the edge cells,
 * so queries stay correct (callers always do an exact distance check).
 */
export class SpatialGrid {
  readonly cols: number;
  readonly rows: number;
  private readonly cellStart: Int32Array;
  private readonly cellCount: Int32Array;
  private readonly items: Int32Array;
  private readonly itemCell: Int32Array;
  private size = 0;

  constructor(
    readonly minX: number,
    readonly maxX: number,
    readonly minZ: number,
    readonly maxZ: number,
    readonly cellSize: number,
    readonly capacity: number,
  ) {
    this.cols = Math.max(1, Math.ceil((maxX - minX) / cellSize));
    this.rows = Math.max(1, Math.ceil((maxZ - minZ) / cellSize));
    const cells = this.cols * this.rows;
    this.cellStart = new Int32Array(cells + 1);
    this.cellCount = new Int32Array(cells);
    this.items = new Int32Array(capacity);
    this.itemCell = new Int32Array(capacity);
  }

  col(x: number): number {
    const c = Math.floor((x - this.minX) / this.cellSize);
    return c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c;
  }

  row(z: number): number {
    const r = Math.floor((z - this.minZ) / this.cellSize);
    return r < 0 ? 0 : r >= this.rows ? this.rows - 1 : r;
  }

  /**
   * Rebuilds the grid. `include(i)` says whether item i exists; xs/zs hold
   * positions for indices 0..count-1.
   */
  rebuild(count: number, xs: ArrayLike<number>, zs: ArrayLike<number>, include: (i: number) => boolean): void {
    this.cellCount.fill(0);
    this.size = 0;
    const n = Math.min(count, this.capacity);
    for (let i = 0; i < n; i++) {
      if (!include(i)) {
        this.itemCell[i] = -1;
        continue;
      }
      const cell = this.row(zs[i] ?? 0) * this.cols + this.col(xs[i] ?? 0);
      this.itemCell[i] = cell;
      this.cellCount[cell] = (this.cellCount[cell] ?? 0) + 1;
    }
    let running = 0;
    for (let c = 0; c < this.cellCount.length; c++) {
      this.cellStart[c] = running;
      running += this.cellCount[c] ?? 0;
    }
    this.cellStart[this.cellCount.length] = running;
    this.size = running;
    // Second pass: place items, reusing cellCount as a write cursor.
    this.cellCount.fill(0);
    for (let i = 0; i < n; i++) {
      const cell = this.itemCell[i] ?? -1;
      if (cell < 0) continue;
      const slot = (this.cellStart[cell] ?? 0) + (this.cellCount[cell] ?? 0);
      this.items[slot] = i;
      this.cellCount[cell] = (this.cellCount[cell] ?? 0) + 1;
    }
  }

  get itemCount(): number {
    return this.size;
  }

  /**
   * Calls `visit(i)` for every item in cells overlapping the rectangle.
   * Return `false` from `visit` to stop early.
   */
  queryRect(x0: number, z0: number, x1: number, z1: number, visit: (i: number) => boolean | void): void {
    const c0 = this.col(Math.min(x0, x1));
    const c1 = this.col(Math.max(x0, x1));
    const r0 = this.row(Math.min(z0, z1));
    const r1 = this.row(Math.max(z0, z1));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cell = r * this.cols + c;
        const end = this.cellStart[cell + 1] ?? 0;
        for (let k = this.cellStart[cell] ?? 0; k < end; k++) {
          if (visit(this.items[k] ?? 0) === false) return;
        }
      }
    }
  }
}
