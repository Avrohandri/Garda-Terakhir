/**
 * Endless "treadmill" placement for repeating scenery modules (bridge spans).
 *
 * `count` modules of `length` meters each extend from their front edge toward
 * −Z. As the world scrolls `distance` meters toward the camera (+Z), modules
 * move forward and wrap around to the far end once they pass behind.
 *
 * Guarantee: for any distance, the interval [nearZ − (count − 1)·length, nearZ]
 * is fully covered by modules, with no gaps or overlaps between them.
 */
export function moduleFrontZ(
  index: number,
  count: number,
  length: number,
  distance: number,
  nearZ: number,
): number {
  const period = count * length;
  return nearZ + length - positiveMod(index * length - distance, period);
}

/** Modulo that always returns a value in [0, m). */
export function positiveMod(value: number, m: number): number {
  const r = value % m;
  // `+ 0` turns −0 (e.g. -3 % 3) into +0.
  return r < 0 ? r + m : r + 0;
}
