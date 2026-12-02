import { describe, expect, it } from 'vitest';
import { approach, clamp, dragPixelsToMeters, squadXLimit } from '../../src/logic/movement';

describe('dragPixelsToMeters', () => {
  it('maps a full-width drag to road width × sensitivity', () => {
    expect(dragPixelsToMeters(400, 400, 9, 1.2)).toBeCloseTo(10.8, 9);
    expect(dragPixelsToMeters(-100, 400, 9, 1.2)).toBeCloseTo(-2.7, 9);
  });

  it('returns 0 for a view with no width', () => {
    expect(dragPixelsToMeters(50, 0, 9, 1.2)).toBe(0);
  });
});

describe('approach (lerp 12/s)', () => {
  it('moves part of the way, never overshoots', () => {
    const x = approach(0, 1, 12, 1 / 60);
    expect(x).toBeGreaterThan(0.15);
    expect(x).toBeLessThan(0.2);
  });

  it('is frame-rate independent', () => {
    let a = 0;
    for (let i = 0; i < 60; i++) a = approach(a, 1, 12, 1 / 60);
    let b = 0;
    for (let i = 0; i < 30; i++) b = approach(b, 1, 12, 1 / 30);
    expect(a).toBeCloseTo(b, 9);
  });

  it('gets within 1 cm of the target in under half a second', () => {
    let x = 0;
    for (let i = 0; i < 30; i++) x = approach(x, 3, 12, 1 / 60);
    expect(3 - x).toBeLessThan(0.01);
  });
});

describe('squadXLimit / clamp', () => {
  it('keeps the formation edge on the road', () => {
    expect(squadXLimit(9, 0.28)).toBeCloseTo(4.22, 9);
    expect(squadXLimit(9, 2.5)).toBeCloseTo(2, 9);
    expect(squadXLimit(9, 6)).toBe(0);
  });

  it('clamps to [min, max]', () => {
    expect(clamp(5, -2, 2)).toBe(2);
    expect(clamp(-5, -2, 2)).toBe(-2);
    expect(clamp(1, -2, 2)).toBe(1);
  });
});
