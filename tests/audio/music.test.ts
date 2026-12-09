import { describe, expect, it } from 'vitest';
import { LEVEL_TRACK, MENU_TRACK, SCALE, degreeFrequency } from '../../src/audio/music';

describe('music loops', () => {
  it.each([
    ['menu', MENU_TRACK],
    ['level', LEVEL_TRACK],
  ] as const)('%s loop: every lane spans exactly one loop', (_name, t) => {
    expect(t.melody).toHaveLength(t.steps);
    expect(t.bass).toHaveLength(t.steps);
    expect(t.drum).toHaveLength(t.steps);
    expect(t.gong.every((g) => g >= 0 && g < t.steps)).toBe(true);
  });

  it('scale degrees climb, and degree 5 is one octave up', () => {
    const f = SCALE.map((_, d) => degreeFrequency(200, d));
    expect([...f].sort((a, b) => a - b)).toEqual(f);
    expect(degreeFrequency(200, 5)).toBeCloseTo(400, 9);
    expect(degreeFrequency(200, -1)).toBeCloseTo(100 * (SCALE[4] ?? 0), 9);
  });
});
