/**
 * Squad formation math (PRD 4.1). Pure, no three.js.
 *
 * Soldiers stand on a hex lattice with `spacing` meters between neighbours.
 * Slots are ordered by distance from the squad center, so the first N slots
 * always form a compact blob whose width grows roughly with √N, and adding or
 * removing soldiers never moves the soldiers that stay.
 */

export interface FormationSlot {
  /** Offset from the squad center, meters (+X right). */
  x: number;
  /** Offset from the squad center, meters (−Z forward). */
  z: number;
}

/** Collision/visual radius of one soldier, meters. */
export const SOLDIER_RADIUS = 0.28;

/** Builds the first `count` hex-lattice slots around the origin. */
export function hexFormation(count: number, spacing: number): FormationSlot[] {
  if (count <= 0) return [];
  // Enough rings to hold `count` points: ring k holds 6k points.
  let rings = 0;
  while (1 + 3 * rings * (rings + 1) < count) rings++;
  rings += 1; // margin so ordering by distance is exact at the boundary

  const rowStep = (spacing * Math.sqrt(3)) / 2;
  const points: FormationSlot[] = [];
  for (let row = -rings; row <= rings; row++) {
    for (let col = -rings; col <= rings; col++) {
      const x = col * spacing + (row & 1 ? spacing / 2 : 0);
      const z = row * rowStep;
      points.push({ x: clean(x), z: clean(z) });
    }
  }

  points.sort((a, b) => {
    const da = round4(a.x * a.x + a.z * a.z);
    const db = round4(b.x * b.x + b.z * b.z);
    if (da !== db) return da - db;
    // Front rows first, then fill symmetrically from the middle, left before right.
    if (a.z !== b.z) return a.z - b.z;
    const ax = Math.abs(a.x);
    const bx = Math.abs(b.x);
    if (ax !== bx) return ax - bx;
    return a.x - b.x;
  });

  return points.slice(0, count);
}

/** Half the width of the formation (outermost soldier edge), meters. */
export function formationHalfWidth(slots: readonly FormationSlot[], count: number): number {
  let max = 0;
  const n = Math.min(count, slots.length);
  for (let i = 0; i < n; i++) {
    const s = slots[i];
    if (s && Math.abs(s.x) > max) max = Math.abs(s.x);
  }
  return n > 0 ? max + SOLDIER_RADIUS : 0;
}

/** How many soldiers are drawn for a logical squad of `count` (PRD 4.1 render cap). */
export function visibleSoldierCount(count: number, maxVisible: number): number {
  if (count <= 0) return 0;
  return Math.min(Math.floor(count), maxVisible);
}

/** How many logical soldiers each drawn soldier stands for (damage multiplier later). */
export function soldiersPerVisible(count: number, maxVisible: number): number {
  const visible = visibleSoldierCount(count, maxVisible);
  return visible === 0 ? 0 : count / visible;
}

function round4(v: number): number {
  return Math.round(v * 1e4) / 1e4;
}

function clean(v: number): number {
  const r = round4(v);
  return r === 0 ? 0 : r; // normalise −0
}
