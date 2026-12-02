/** Pure combat math (PRD 3 & 4). No three.js, no allocation. */

const DEG = Math.PI / 180;

/**
 * Total squad DPS (PRD 4):
 * DPS = N × damage × fireRate × pellets × dmgMult × rateMult
 */
export function computeDps(
  soldiers: number,
  weapon: { damage: number; fireRate: number; pellets: number },
  dmgMult = 1,
  rateMult = 1,
): number {
  return soldiers * weapon.damage * weapon.fireRate * weapon.pellets * dmgMult * rateMult;
}

/** Enemy HP multiplier per level (PRD 4.5): 1 + 0.15 × (level − 1). */
export function enemyHpForLevel(baseHp: number, level: number, scalePerLevel: number): number {
  return baseHp * (1 + scalePerLevel * (Math.max(1, level) - 1));
}

/**
 * True if target (tx, tz) is within `range` and inside the ±`halfAngleDeg` cone
 * in front of a shooter at (sx, sz). Forward is −Z.
 */
export function inTargetCone(sx: number, sz: number, tx: number, tz: number, range: number, halfAngleDeg: number): boolean {
  const dz = tz - sz;
  if (dz >= 0) return false; // behind or level with the shooter
  const dx = tx - sx;
  if (dx * dx + dz * dz > range * range) return false;
  return Math.abs(dx) <= -dz * Math.tan(halfAngleDeg * DEG);
}

/** Mutable 2D direction used by `steerToward` (avoids allocating). */
export interface Dir2 {
  x: number;
  z: number;
}

/**
 * Rotates the unit direction `dir` toward the point (tx, tz) as seen from
 * (px, pz), by at most `maxTurnRad`. Writes into `dir`.
 */
export function steerToward(dir: Dir2, px: number, pz: number, tx: number, tz: number, maxTurnRad: number): Dir2 {
  const wantX = tx - px;
  const wantZ = tz - pz;
  const len = Math.hypot(wantX, wantZ);
  if (len < 1e-6) return dir;
  const current = Math.atan2(dir.x, dir.z);
  const desired = Math.atan2(wantX / len, wantZ / len);
  let delta = desired - current;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  if (delta > maxTurnRad) delta = maxTurnRad;
  else if (delta < -maxTurnRad) delta = -maxTurnRad;
  const angle = current + delta;
  dir.x = Math.sin(angle);
  dir.z = Math.cos(angle);
  return dir;
}

/**
 * Swept hit test: does the segment (x0,z0)→(x1,z1) pass within `r` of (cx, cz)?
 * Prevents fast bullets tunnelling through zombies between ticks.
 */
export function segmentHitsCircle(x0: number, z0: number, x1: number, z1: number, cx: number, cz: number, r: number): boolean {
  const sx = x1 - x0;
  const sz = z1 - z0;
  const lenSq = sx * sx + sz * sz;
  let t = lenSq > 0 ? ((cx - x0) * sx + (cz - z0) * sz) / lenSq : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const dx = x0 + sx * t - cx;
  const dz = z0 + sz * t - cz;
  return dx * dx + dz * dz <= r * r;
}

/** Small deterministic PRNG (mulberry32) so simulations and tests are repeatable. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
