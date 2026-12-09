/**
 * Automatic graphics quality (M8, PRD 7: 60 fps, never below 45). Watches the
 * real frame time and steps the quality level down when frames are slow, and
 * back up only after a long smooth stretch. A level that had to be left twice
 * is never tried again, so the game does not oscillate. Pure, no `three`.
 *
 * Levels (applied by GameView): 0 = full, 1 = lower resolution and no enemy
 * shadows, 2 = lower resolution still and a smaller shadow map, 3 = native
 * resolution 1× and no shadows at all.
 */
export const LOWEST_QUALITY = 3;

/** Step down when the smoothed frame time is above this (≈ 48 fps). */
const SLOW_FRAME = 1 / 48;
/** Step up only when smoothed frames stay under this (≈ 58 fps)… */
const SMOOTH_FRAME = 1 / 58;
/** …for this long. */
const SMOOTH_SECONDS = 12;
/** Wait after any change before judging again (the new level needs to settle). */
const SETTLE_SECONDS = 2.5;
/** Weight of the newest frame in the moving average. */
const EMA = 0.06;

export interface QualityGovernor {
  level: number;
  /** Smoothed frame time (s). */
  avg: number;
  settle: number;
  smooth: number;
  /** How often each level was left because it was too slow. */
  readonly failures: number[];
  /** Fixed level (from `?quality=`): never changes. */
  readonly locked: boolean;
}

export function createQualityGovernor(start = 0, locked = false): QualityGovernor {
  return {
    level: clampLevel(start),
    avg: 1 / 60,
    settle: SETTLE_SECONDS,
    smooth: 0,
    failures: new Array<number>(LOWEST_QUALITY + 1).fill(0),
    locked,
  };
}

/** Feeds one frame; returns true when the level changed. */
export function updateQualityGovernor(g: QualityGovernor, frameDt: number): boolean {
  if (g.locked || !(frameDt > 0) || frameDt > 0.25) return false; // stalls (tab switch) say nothing
  g.avg += (frameDt - g.avg) * EMA;
  g.settle -= frameDt;
  if (g.settle > 0) return false;

  if (g.avg > SLOW_FRAME && g.level < LOWEST_QUALITY) {
    g.failures[g.level] = (g.failures[g.level] ?? 0) + 1;
    return change(g, g.level + 1);
  }
  g.smooth = g.avg < SMOOTH_FRAME ? g.smooth + frameDt : 0;
  const better = g.level - 1;
  if (g.smooth >= SMOOTH_SECONDS && better >= 0 && (g.failures[better] ?? 0) < 2) return change(g, better);
  return false;
}

function change(g: QualityGovernor, level: number): boolean {
  g.level = level;
  g.settle = SETTLE_SECONDS;
  g.smooth = 0;
  g.avg = 1 / 60;
  return true;
}

function clampLevel(level: number): number {
  return Math.max(0, Math.min(LOWEST_QUALITY, Math.round(level)));
}
