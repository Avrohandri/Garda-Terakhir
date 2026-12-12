/** Laser tail length limits (m). Between them it follows the gap to the previous shot. */
export const TAIL_MIN = 3.5;
export const TAIL_MAX = 12;
/** The tail stops this much short of the shot before it, so fast guns still flicker a little. */
export const TAIL_GAP = 0.9;

/**
 * Tail length (m) for bullets flying at `speed` from a gun firing `shotsPerSecond`:
 * it reaches back almost to the guard's previous shot, so the stream reads as one beam.
 */
export function tracerTail(speed: number, shotsPerSecond: number): number {
  return Math.min(TAIL_MAX, Math.max(TAIL_MIN, speed / shotsPerSecond - TAIL_GAP));
}

/** Visible length (m) of a bullet that has flown `age` seconds: never behind the muzzle. */
export function tracerLength(tail: number, age: number, speed: number): number {
  return Math.min(tail, age * speed + 0.15);
}
