/** Pure camera math (no three.js), see PRD section 6 "Kamera". */

export interface CameraConfig {
  /** Vertical field of view in degrees at the reference aspect ratio. */
  fov: number;
  /** Meters above the road. */
  height: number;
  /** Meters behind the squad (+Z). */
  distanceBehind: number;
  /** Meters ahead of the squad (−Z) the camera looks at. */
  lookAhead: number;
  /** Fraction of the squad's X the camera follows (0 = fixed, 1 = locked). */
  followX: number;
  /** Width / height the FOV was designed for (9:16 portrait = 0.5625). */
  referenceAspect: number;
}

export interface CameraPose {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
}

export function createCameraPose(): CameraPose {
  return { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0 };
}

/** Writes the camera position and look-at target into `out` (no allocation). */
export function computeCameraPose(
  out: CameraPose,
  squadX: number,
  squadZ: number,
  cfg: CameraConfig,
): CameraPose {
  const x = squadX * cfg.followX;
  out.px = x;
  out.py = cfg.height;
  out.pz = squadZ + cfg.distanceBehind;
  out.tx = x;
  out.ty = 0;
  out.tz = squadZ - cfg.lookAhead;
  return out;
}

const DEG = Math.PI / 180;

/**
 * Keeps the horizontal field of view constant on screens narrower (taller)
 * than the reference aspect, so the full road width stays visible on
 * 19.5:9 phones. On wider screens the base vertical FOV is kept.
 */
export function fitVerticalFov(baseFovDeg: number, referenceAspect: number, aspect: number): number {
  if (!(aspect > 0) || aspect >= referenceAspect) return baseFovDeg;
  const halfTan = Math.tan((baseFovDeg * DEG) / 2) * (referenceAspect / aspect);
  return (2 * Math.atan(halfTan)) / DEG;
}
