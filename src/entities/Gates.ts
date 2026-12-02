import type { GateKind, GateOp, GateSpec } from '../logic/gateMath';

/** One math gate. Objects are preallocated and reused (no allocation in the loop). */
export interface Gate extends GateSpec {
  active: boolean;
  /** Increments on every reuse so the renderer can tell gates apart. */
  gen: number;
  kind: GateKind;
  op: GateOp;
  value: number;
  /** Slot of the other gate in a pair, or −1 for a single gate. */
  partner: number;
  /** Panel spans x0..x1 at depth z (meters). */
  x0: number;
  x1: number;
  z: number;
  prevZ: number;
  /** How the gate left play: 0 = still active / despawned, 1 = chosen, 2 = discarded partner. */
  exit: 0 | 1 | 2;
}

export class Gates {
  readonly list: Gate[];

  constructor(readonly capacity: number) {
    this.list = Array.from({ length: capacity }, () => ({
      active: false,
      gen: 0,
      kind: 'squad' as GateKind,
      op: 'add' as GateOp,
      value: 0,
      partner: -1,
      x0: 0,
      x1: 0,
      z: 0,
      prevZ: 0,
      exit: 0 as const,
    }));
  }

  reset(): void {
    for (const g of this.list) g.active = false;
  }

  get liveCount(): number {
    let n = 0;
    for (const g of this.list) if (g.active) n++;
    return n;
  }

  /** Returns the slot index, or −1 if every slot is in use. */
  spawn(spec: GateSpec, x0: number, x1: number, z: number): number {
    for (let i = 0; i < this.list.length; i++) {
      const g = this.list[i];
      if (!g || g.active) continue;
      g.active = true;
      g.gen++;
      g.kind = spec.kind;
      g.op = spec.op;
      g.value = spec.value;
      g.partner = -1;
      g.x0 = Math.min(x0, x1);
      g.x1 = Math.max(x0, x1);
      g.z = z;
      g.prevZ = z;
      g.exit = 0;
      return i;
    }
    return -1;
  }
}
