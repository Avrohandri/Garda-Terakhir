/** Struct-of-arrays pool for bullets (PRD 7: max 600 alive). */
export class Bullets {
  readonly alive: Uint8Array;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly prevX: Float32Array;
  readonly prevZ: Float32Array;
  /** Unit direction on the XZ plane. */
  readonly dx: Float32Array;
  readonly dz: Float32Array;
  readonly damage: Float32Array;
  /** Seconds left before the bullet expires (range / speed). */
  readonly life: Float32Array;
  /** Seconds since the shot (the tracer never trails further back than the muzzle). */
  readonly age: Float32Array;
  /** Remaining enemies the bullet may pass through. */
  readonly pierce: Uint8Array;
  readonly knockback: Float32Array;
  /** Homing target slot, its kind (TargetKind) and generation; target −1 = none. */
  readonly target: Int32Array;
  readonly targetKind: Uint8Array;
  readonly targetGen: Uint32Array;
  /** Last thing hit (zombie slot, or −2 − barrel slot) so a piercing bullet does not hit it twice. */
  readonly lastHit: Int32Array;
  highWater = 0;
  liveCount = 0;
  private readonly free: Int32Array;
  private freeTop = 0;

  constructor(readonly capacity: number) {
    this.alive = new Uint8Array(capacity);
    this.x = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.prevX = new Float32Array(capacity);
    this.prevZ = new Float32Array(capacity);
    this.dx = new Float32Array(capacity);
    this.dz = new Float32Array(capacity);
    this.damage = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.pierce = new Uint8Array(capacity);
    this.knockback = new Float32Array(capacity);
    this.target = new Int32Array(capacity);
    this.targetKind = new Uint8Array(capacity);
    this.targetGen = new Uint32Array(capacity);
    this.lastHit = new Int32Array(capacity);
    this.free = new Int32Array(capacity);
    this.reset();
  }

  reset(): void {
    this.alive.fill(0);
    this.highWater = 0;
    this.liveCount = 0;
    for (let i = 0; i < this.capacity; i++) this.free[i] = this.capacity - 1 - i;
    this.freeTop = this.capacity;
  }

  /** Returns the slot index, or −1 if the pool is full (the shot is skipped). */
  spawn(x: number, z: number, dx: number, dz: number, damage: number, life: number, pierce: number, knockback: number): number {
    if (this.freeTop === 0) return -1;
    const i = this.free[--this.freeTop] ?? -1;
    if (i < 0) return -1;
    this.alive[i] = 1;
    this.x[i] = x;
    this.z[i] = z;
    this.prevX[i] = x;
    this.prevZ[i] = z;
    this.dx[i] = dx;
    this.dz[i] = dz;
    this.damage[i] = damage;
    this.life[i] = life;
    this.age[i] = 0;
    this.pierce[i] = pierce;
    this.knockback[i] = knockback;
    this.target[i] = -1;
    this.targetKind[i] = 0;
    this.targetGen[i] = 0;
    this.lastHit[i] = -1;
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
