import type { EnemyDef, EnemyId } from '../data';

/** Enemy kinds as small integers for typed arrays. Order matches ENEMY_KINDS. */
export const ENEMY_KINDS: readonly EnemyId[] = ['pocong', 'kuntilanak', 'genderuwo', 'tuyul', 'banaspati', 'babi'];

/**
 * Struct-of-arrays pool for every zombie (PRD 7: pooling, no allocation in the
 * loop). Slot `i` is live when `alive[i] === 1`. `gen[i]` increments whenever a
 * slot is reused, so bullets can tell if their target is still the same zombie.
 */
export class Zombies {
  readonly alive: Uint8Array;
  readonly kind: Uint8Array;
  readonly gen: Uint32Array;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly prevX: Float32Array;
  readonly prevZ: Float32Array;
  readonly hp: Float32Array;
  readonly maxHp: Float32Array;
  readonly radius: Float32Array;
  /** Simulation time of the last bullet hit (render flashes white for 0.05 s). */
  readonly lastHit: Float32Array;
  /** Per-zombie random 0..1 used for animation phase / tint variety. */
  readonly seed: Float32Array;
  /** Highest slot index ever used + 1 (iteration bound). */
  highWater = 0;
  liveCount = 0;
  private readonly free: Int32Array;
  private freeTop = 0;

  constructor(readonly capacity: number) {
    this.alive = new Uint8Array(capacity);
    this.kind = new Uint8Array(capacity);
    this.gen = new Uint32Array(capacity);
    this.x = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.prevX = new Float32Array(capacity);
    this.prevZ = new Float32Array(capacity);
    this.hp = new Float32Array(capacity);
    this.maxHp = new Float32Array(capacity);
    this.radius = new Float32Array(capacity);
    this.lastHit = new Float32Array(capacity).fill(-1);
    this.seed = new Float32Array(capacity);
    this.free = new Int32Array(capacity);
    this.reset();
  }

  reset(): void {
    this.alive.fill(0);
    this.highWater = 0;
    this.liveCount = 0;
    // Free list hands out low indices first.
    for (let i = 0; i < this.capacity; i++) this.free[i] = this.capacity - 1 - i;
    this.freeTop = this.capacity;
  }

  /** Returns the slot index, or −1 if the pool is full. */
  spawn(kindIndex: number, def: EnemyDef, hp: number, x: number, z: number, seed: number): number {
    if (this.freeTop === 0) return -1;
    const i = this.free[--this.freeTop] ?? -1;
    if (i < 0) return -1;
    this.alive[i] = 1;
    this.kind[i] = kindIndex;
    this.gen[i] = (this.gen[i] ?? 0) + 1;
    this.x[i] = x;
    this.z[i] = z;
    this.prevX[i] = x;
    this.prevZ[i] = z;
    this.hp[i] = hp;
    this.maxHp[i] = hp;
    this.radius[i] = def.radius;
    this.lastHit[i] = -1;
    this.seed[i] = seed;
    if (i + 1 > this.highWater) this.highWater = i + 1;
    this.liveCount++;
    return i;
  }

  kill(i: number): void {
    if (this.alive[i] !== 1) return;
    this.alive[i] = 0;
    this.free[this.freeTop++] = i;
    this.liveCount--;
  }
}
