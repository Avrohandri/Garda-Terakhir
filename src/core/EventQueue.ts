/**
 * Fixed-capacity queue of simulation events for the output layer (effects,
 * audio, UI). The simulation pushes; the renderer reads and clears once per
 * frame. Overflow is dropped silently (events are cosmetic only).
 */
export const GameEvent = {
  /** Zombie killed by bullets. a = enemy kind index. */
  ZombieKilled: 1,
  /** Zombie reached the squad and died on contact. a = soldiers lost. */
  ZombieContact: 2,
  /** A bullet hit something. a = damage dealt. */
  BulletHit: 3,
  /** Squad passed a gate. x = gate center, a = +1 helpful / −1 harmful (red). */
  GatePassed: 4,
  /** A reward was paid out. x/z = barrel, a = barrel slot × 4 + reward index. */
  RewardGiven: 5,
  /** A barrel was shot to pieces. a = barrel slot. */
  BarrelDestroyed: 6,
  /** An unbroken barrel hit the squad. a = soldiers lost. */
  BarrelCrashed: 7,
  /** The boss hit the squad. a = soldiers lost. */
  BossAttack: 8,
  BossKilled: 9,
} as const;
export type GameEvent = (typeof GameEvent)[keyof typeof GameEvent];

export class EventQueue {
  readonly type: Uint8Array;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly a: Float32Array;
  length = 0;

  constructor(readonly capacity: number) {
    this.type = new Uint8Array(capacity);
    this.x = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.a = new Float32Array(capacity);
  }

  push(type: GameEvent, x: number, z: number, a = 0): void {
    if (this.length >= this.capacity) return;
    const i = this.length++;
    this.type[i] = type;
    this.x[i] = x;
    this.z[i] = z;
    this.a[i] = a;
  }

  clear(): void {
    this.length = 0;
  }
}
