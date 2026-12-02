import { describe, expect, it } from 'vitest';
import { SpatialGrid } from '../../src/core/SpatialGrid';
import { createRng } from '../../src/logic/combat';

function collect(grid: SpatialGrid, x0: number, z0: number, x1: number, z1: number): number[] {
  const out: number[] = [];
  grid.queryRect(x0, z0, x1, z1, (i) => {
    out.push(i);
  });
  return out.sort((a, b) => a - b);
}

describe('SpatialGrid', () => {
  it('finds exactly the items in the queried cells', () => {
    const grid = new SpatialGrid(-8, 8, -90, 20, 2, 16);
    const xs = [0.5, 3.5, -7.9, 0.5];
    const zs = [-10.5, -10.5, 15, -50];
    grid.rebuild(4, xs, zs, () => true);
    expect(grid.itemCount).toBe(4);
    expect(collect(grid, 0, -11, 1, -10)).toEqual([0]);
    expect(collect(grid, 0, -11, 4, -10)).toEqual([0, 1]);
    expect(collect(grid, -8, -90, 8, 20)).toEqual([0, 1, 2, 3]);
  });

  it('skips excluded items', () => {
    const grid = new SpatialGrid(-8, 8, -90, 20, 2, 4);
    grid.rebuild(3, [0, 0, 0], [0, 0, 0], (i) => i !== 1);
    expect(collect(grid, -1, -1, 1, 1)).toEqual([0, 2]);
  });

  it('clamps out-of-bounds positions into edge cells instead of losing them', () => {
    const grid = new SpatialGrid(-8, 8, -90, 20, 2, 4);
    grid.rebuild(2, [100, -100], [500, -500], () => true);
    expect(collect(grid, 7, 19, 7.5, 19.5)).toEqual([0]);
    expect(collect(grid, -8, -90, -7.5, -89)).toEqual([1]);
  });

  it('agrees with brute force on random data', () => {
    const rng = createRng(7);
    const n = 300;
    const xs = Array.from({ length: n }, () => -8 + rng() * 16);
    const zs = Array.from({ length: n }, () => -90 + rng() * 110);
    const grid = new SpatialGrid(-8, 8, -90, 20, 2, n);
    grid.rebuild(n, xs, zs, () => true);
    for (let q = 0; q < 50; q++) {
      const cx = -8 + rng() * 16;
      const cz = -90 + rng() * 110;
      const r = 1 + rng() * 6;
      const found = new Set<number>();
      grid.queryRect(cx - r, cz - r, cx + r, cz + r, (i) => {
        found.add(i);
      });
      for (let i = 0; i < n; i++) {
        if (Math.hypot((xs[i] ?? 0) - cx, (zs[i] ?? 0) - cz) <= r) expect(found.has(i)).toBe(true);
      }
    }
  });

  it('stops early when the visitor returns false', () => {
    const grid = new SpatialGrid(-8, 8, -90, 20, 2, 10);
    grid.rebuild(10, new Array(10).fill(0), new Array(10).fill(0), () => true);
    let visits = 0;
    grid.queryRect(-1, -1, 1, 1, () => {
      visits++;
      return visits < 3;
    });
    expect(visits).toBe(3);
  });
});
