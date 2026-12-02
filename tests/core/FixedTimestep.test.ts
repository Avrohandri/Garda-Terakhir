import { describe, expect, it } from 'vitest';
import { FixedTimestep } from '../../src/core/FixedTimestep';

const STEP = 1 / 60;

describe('FixedTimestep', () => {
  it('runs one tick per exact step of real time', () => {
    const loop = new FixedTimestep(STEP, 5);
    expect(loop.advance(STEP)).toBe(1);
    expect(loop.advance(STEP)).toBe(1);
    expect(loop.advance(STEP)).toBe(1);
  });

  it('accumulates partial frames until a full step is reached', () => {
    const loop = new FixedTimestep(STEP, 5);
    expect(loop.advance(STEP * 0.4)).toBe(0);
    expect(loop.alpha).toBeCloseTo(0.4, 6);
    expect(loop.advance(STEP * 0.4)).toBe(0);
    expect(loop.advance(STEP * 0.4)).toBe(1);
    expect(loop.alpha).toBeCloseTo(0.2, 6);
  });

  it('simulates 60 ticks for one second at 144 Hz rendering', () => {
    const loop = new FixedTimestep(STEP, 5);
    let ticks = 0;
    for (let i = 0; i < 144; i++) ticks += loop.advance(1 / 144);
    expect(ticks).toBe(60);
  });

  it('caps ticks per frame and drops the backlog after a long stall', () => {
    const loop = new FixedTimestep(STEP, 5);
    expect(loop.advance(1)).toBe(5);
    expect(loop.alpha).toBeLessThan(1);
    expect(loop.advance(STEP)).toBe(1);
  });

  it('ignores zero, negative and NaN deltas', () => {
    const loop = new FixedTimestep(STEP, 5);
    expect(loop.advance(0)).toBe(0);
    expect(loop.advance(-1)).toBe(0);
    expect(loop.advance(Number.NaN)).toBe(0);
    expect(loop.alpha).toBe(0);
  });

  it('rejects invalid configuration', () => {
    expect(() => new FixedTimestep(0, 5)).toThrow();
    expect(() => new FixedTimestep(STEP, 0)).toThrow();
  });
});
