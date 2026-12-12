import { describe, expect, it } from 'vitest';
import { RateLimiter, VoiceLimiter, addTrauma, createShake, shakeOffset, stepShake, writeDigits, COMBO_GAP, COMBO_TOP, nextCombo } from '../../src/logic/feel';

describe('screen shake', () => {
  it('trauma stacks up to 1 and fades out', () => {
    const s = createShake();
    addTrauma(s, 0.7);
    addTrauma(s, 0.7);
    expect(s.trauma).toBe(1);
    for (let i = 0; i < 60; i++) stepShake(s, 1 / 60);
    expect(s.trauma).toBe(0);
    expect(shakeOffset(s, 1, 0)).toBeCloseTo(0, 9);
  });

  it('never moves the camera further than the max offset', () => {
    const s = createShake();
    addTrauma(s, 1);
    for (let i = 0; i < 200; i++) {
      s.time += 0.013;
      expect(Math.abs(shakeOffset(s, 0.5, 1))).toBeLessThanOrEqual(0.5 + 1e-9);
    }
  });
});

describe('writeDigits', () => {
  it('writes the rounded digits, most significant first', () => {
    const out = new Uint8Array(4);
    expect(writeDigits(0, out)).toBe(1);
    expect(out[0]).toBe(0);
    expect(writeDigits(307.6, out)).toBe(3);
    expect([...out.subarray(0, 3)]).toEqual([3, 0, 8]);
    expect(writeDigits(123456, out)).toBe(4);
    expect([...out]).toEqual([9, 9, 9, 9]);
  });
});

describe('VoiceLimiter (PRD 6: max 8 gunshots at once)', () => {
  it('refuses a 9th overlapping voice and frees slots as voices end', () => {
    const v = new VoiceLimiter(8);
    let started = 0;
    for (let i = 0; i < 20; i++) if (v.tryStart(1, 0.1)) started++;
    expect(started).toBe(8);
    expect(v.active(1.05)).toBe(8);
    expect(v.tryStart(1.1, 0.1)).toBe(true);
    expect(v.active(1.15)).toBe(1);
  });
});

describe('RateLimiter', () => {
  it('allows a burst, then the steady rate', () => {
    const r = new RateLimiter(10, 3);
    expect([r.take(0), r.take(0), r.take(0), r.take(0)]).toEqual([true, true, true, false]);
    expect(r.take(0.1)).toBe(true);
    expect(r.take(0.1)).toBe(false);
  });
});

describe('kill combo', () => {
  it('climbs while kills keep coming, up to the top step', () => {
    let step = 0;
    for (let i = 0; i < 5; i++) step = nextCombo(step, 0.1);
    expect(step).toBe(5);
    for (let i = 0; i < 50; i++) step = nextCombo(step, 0);
    expect(step).toBe(COMBO_TOP);
  });

  it('starts over after a pause', () => {
    expect(nextCombo(7, COMBO_GAP)).toBe(0);
    expect(nextCombo(7, COMBO_GAP - 0.01)).toBe(8);
  });
});
