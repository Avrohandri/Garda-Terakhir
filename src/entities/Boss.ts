/** The single boss of a level (PRD 4.5). */
export interface Boss {
  active: boolean;
  /** Index into `enemies.bosses` (which giant ghost). */
  kind: number;
  gen: number;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  hp: number;
  maxHp: number;
  /** Seconds until the next blow while in reach. */
  attackTimer: number;
  canEnrage: boolean;
  enraged: boolean;
  lastHit: number;
  lastAttack: number;
}

export function createBoss(): Boss {
  return {
    active: false,
    kind: 0,
    gen: 0,
    x: 0,
    z: 0,
    prevX: 0,
    prevZ: 0,
    hp: 0,
    maxHp: 1,
    attackTimer: 0,
    canEnrage: false,
    enraged: false,
    lastHit: -1,
    lastAttack: -1,
  };
}
