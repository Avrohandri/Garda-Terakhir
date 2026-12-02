/** Squad steering math (PRD section 3 "Kontrol"). Pure, no three.js. */

/**
 * Converts a horizontal drag in screen pixels into meters of squad movement.
 * Dragging across the full width of the game view moves the squad one road
 * width times `sensitivity`. Relative: the squad never jumps to the finger.
 */
export function dragPixelsToMeters(dxPixels: number, viewWidthPixels: number, roadWidth: number, sensitivity: number): number {
  if (!(viewWidthPixels > 0)) return 0;
  return (dxPixels / viewWidthPixels) * roadWidth * sensitivity;
}

/**
 * Frame-rate independent exponential smoothing toward `target`.
 * `ratePerSecond` = 12 closes ~18% of the gap per 60 Hz tick.
 */
export function approach(current: number, target: number, ratePerSecond: number, dt: number): number {
  const t = 1 - Math.exp(-ratePerSecond * dt);
  return current + (target - current) * t;
}

/** Largest |x| the squad center may reach so no soldier leaves the road. */
export function squadXLimit(roadWidth: number, formationHalfWidth: number): number {
  return Math.max(0, roadWidth / 2 - formationHalfWidth);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
