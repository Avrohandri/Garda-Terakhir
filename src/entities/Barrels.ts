import type { BarrelKind } from '../data';
import type { Reward } from '../logic/rewards';

/** What a level / spawner asks for (matches the PRD level JSON shape). */
export interface BarrelSpec {
  kind: BarrelKind;
  hp: number;
  /** 0 rewards (Tire Stack), 1 (barrel) or 2–3 (Reward Stack, PRD 4.4). */
  rewards: Reward[];
}

/** One shootable target with HP and rewards. Preallocated, reused. */
export interface Barrel {
  active: boolean;
  gen: number;
  kind: BarrelKind;
  x: number;
  z: number;
  prevZ: number;
  radius: number;
  hp: number;
  maxHp: number;
  rewards: Reward[];
  /** Rewards already paid out. */
  given: number;
  /** Simulation time of the last bullet hit (render flash). */
  lastHit: number;
  /** How it left play: 0 = active / scrolled away, 1 = destroyed by fire, 2 = crashed into the squad. */
  exit: 0 | 1 | 2;
}

export class Barrels {
  readonly list: Barrel[];

  constructor(readonly capacity: number) {
    this.list = Array.from({ length: capacity }, () => ({
      active: false,
      gen: 0,
      kind: 'barrel' as BarrelKind,
      x: 0,
      z: 0,
      prevZ: 0,
      radius: 0.7,
      hp: 0,
      maxHp: 1,
      rewards: [] as Reward[],
      given: 0,
      lastHit: -1,
      exit: 0 as const,
    }));
  }

  reset(): void {
    for (const b of this.list) b.active = false;
  }

  get liveCount(): number {
    let n = 0;
    for (const b of this.list) if (b.active) n++;
    return n;
  }

  spawn(spec: BarrelSpec, radius: number, x: number, z: number): number {
    for (let i = 0; i < this.list.length; i++) {
      const b = this.list[i];
      if (!b || b.active) continue;
      b.active = true;
      b.gen++;
      b.kind = spec.kind;
      b.x = x;
      b.z = z;
      b.prevZ = z;
      b.radius = radius;
      b.hp = Math.max(1, spec.hp);
      b.maxHp = b.hp;
      b.rewards = spec.rewards;
      b.given = 0;
      b.lastHit = -1;
      b.exit = 0;
      return i;
    }
    return -1;
  }
}
