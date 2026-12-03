import { describe, expect, it } from 'vitest';
import { loadTuning } from '../../src/data';

describe('tuning.json defaults match the PRD', () => {
  const t = loadTuning();

  it('world (section 3 & 5)', () => {
    expect(t.world.scrollSpeed).toBe(6);
    expect(t.world.roadWidth).toBe(9);
    expect(t.world.lanes).toEqual([-3, 0, 3]);
    expect(t.world.spawnAhead).toBe(110); // PRD says 60, but tall phones see ~105 m ahead
    expect(t.world.despawnBehind).toBe(10);
  });

  it('squad and input (sections 3 & 4)', () => {
    expect(t.squad.maxSoldiers).toBe(200);
    expect(t.squad.maxVisibleSoldiers).toBe(60);
    expect(t.squad.spacing).toBe(0.6);
    expect(t.input).toEqual({ dragSensitivity: 1.2, lerpPerSecond: 12, keyboardSpeed: 8 });
  });

  it('camera (section 6)', () => {
    // lookAhead is 7 instead of the PRD's 10 m: with 10 m the squad sits ~17% from
    // the bottom of the screen, but PRD section 3 asks for ~25% (see camera.test.ts).
    expect(t.camera).toMatchObject({ fov: 50, height: 14, distanceBehind: 12, lookAhead: 7, followX: 0.3 });
  });

  it('returns an independent copy each call', () => {
    const a = loadTuning();
    a.world.scrollSpeed = 99;
    expect(loadTuning().world.scrollSpeed).toBe(6);
  });
});
