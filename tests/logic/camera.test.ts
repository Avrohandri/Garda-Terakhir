import { describe, expect, it } from 'vitest';
import { loadTuning } from '../../src/data';
import { computeCameraPose, createCameraPose, fitVerticalFov, type CameraConfig } from '../../src/logic/camera';

const CFG: CameraConfig = {
  fov: 50,
  height: 14,
  distanceBehind: 12,
  lookAhead: 10,
  followX: 0.3,
  referenceAspect: 9 / 16,
};

describe('computeCameraPose', () => {
  it('matches the PRD: 14 m up, 12 m behind, looking 10 m ahead', () => {
    const p = computeCameraPose(createCameraPose(), 0, 0, CFG);
    expect(p).toEqual({ px: 0, py: 14, pz: 12, tx: 0, ty: 0, tz: -10 });
  });

  it('follows only 30% of the squad X', () => {
    const p = computeCameraPose(createCameraPose(), 4, 0, CFG);
    expect(p.px).toBeCloseTo(1.2, 9);
    expect(p.tx).toBeCloseTo(1.2, 9);
  });

  it('writes into the given object instead of allocating', () => {
    const out = createCameraPose();
    expect(computeCameraPose(out, 1, 0, CFG)).toBe(out);
  });
});

/**
 * Where a ground point at the squad (z = 0) lands on screen, as a fraction of the
 * screen height measured from the bottom, for the camera pose above (no roll).
 */
function squadScreenFractionFromBottom(cfg: CameraConfig): number {
  const h = cfg.height;
  const back = cfg.distanceBehind;
  const ahead = cfg.lookAhead;
  // NDC y of the point (0, 0, 0) seen from (0, h, back) looking at (0, 0, −ahead).
  const ndcY = (-h * ahead) / ((h * h + back * (back + ahead)) * Math.tan((cfg.fov * Math.PI) / 360));
  return (ndcY + 1) / 2;
}

describe('squad screen position (PRD section 3: ~25% from the bottom)', () => {
  it('shipped tuning puts the squad about a quarter up the screen', () => {
    const shipped = loadTuning().camera;
    const fraction = squadScreenFractionFromBottom(shipped);
    expect(fraction).toBeGreaterThan(0.22);
    expect(fraction).toBeLessThan(0.28);
  });

  it('the literal PRD lookAhead of 10 m would put it too low (~17%)', () => {
    expect(squadScreenFractionFromBottom(CFG)).toBeCloseTo(0.174, 2);
  });
});

describe('fitVerticalFov', () => {
  const hfov = (vfovDeg: number, aspect: number) =>
    (2 * Math.atan(Math.tan((vfovDeg * Math.PI) / 360) * aspect) * 180) / Math.PI;

  it('keeps the base FOV at the reference aspect and on wider screens', () => {
    expect(fitVerticalFov(50, 9 / 16, 9 / 16)).toBe(50);
    expect(fitVerticalFov(50, 9 / 16, 16 / 9)).toBe(50);
  });

  it('widens the vertical FOV on taller phones so horizontal FOV stays the same', () => {
    const tall = 9 / 19.5;
    const fov = fitVerticalFov(50, 9 / 16, tall);
    expect(fov).toBeGreaterThan(50);
    expect(hfov(fov, tall)).toBeCloseTo(hfov(50, 9 / 16), 6);
  });

  it('falls back to the base FOV for invalid aspect values', () => {
    expect(fitVerticalFov(50, 9 / 16, 0)).toBe(50);
    expect(fitVerticalFov(50, 9 / 16, Number.NaN)).toBe(50);
  });
});
