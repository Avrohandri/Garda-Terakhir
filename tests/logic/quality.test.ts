import { describe, expect, it } from 'vitest';
import { createQualityGovernor, LOWEST_QUALITY, updateQualityGovernor } from '../../src/logic/quality';

/** Runs `seconds` of frames at a fixed frame time; returns how many level changes happened. */
function feed(g: ReturnType<typeof createQualityGovernor>, frameDt: number, seconds: number): number {
  let changes = 0;
  for (let t = 0; t < seconds; t += frameDt) if (updateQualityGovernor(g, frameDt)) changes++;
  return changes;
}

describe('quality governor (M8: 60 fps, never below 45)', () => {
  it('keeps full quality while frames are smooth', () => {
    const g = createQualityGovernor();
    feed(g, 1 / 60, 30);
    expect(g.level).toBe(0);
  });

  it('steps down one level at a time while frames stay slow, down to the lowest', () => {
    const g = createQualityGovernor();
    feed(g, 1 / 40, 4);
    expect(g.level).toBe(1);
    feed(g, 1 / 40, 30);
    expect(g.level).toBe(LOWEST_QUALITY);
  });

  it('ignores single hitches and stalls', () => {
    const g = createQualityGovernor();
    for (let i = 0; i < 600; i++) updateQualityGovernor(g, i % 120 === 0 ? 0.05 : 1 / 60);
    updateQualityGovernor(g, 2); // tab was hidden
    expect(g.level).toBe(0);
  });

  it('steps back up only after a long smooth stretch, and gives up on a level that failed twice', () => {
    const g = createQualityGovernor();
    feed(g, 1 / 40, 2.6); // 0 → 1
    expect(g.level).toBe(1);
    feed(g, 1 / 60, 8);
    expect(g.level).toBe(1); // not yet
    feed(g, 1 / 60, 10);
    expect(g.level).toBe(0); // back up
    feed(g, 1 / 40, 2.6); // fails again
    expect(g.level).toBe(1);
    feed(g, 1 / 60, 60);
    expect(g.level).toBe(1); // level 0 failed twice: stays put, no oscillation
  });

  it('a locked level (?quality=) never changes', () => {
    const g = createQualityGovernor(2, true);
    feed(g, 1 / 20, 10);
    expect(g.level).toBe(2);
  });
});
