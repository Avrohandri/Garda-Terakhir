/** Pure helpers for game feel (PRD 6): screen shake, digit layout, sound voice limits. */

/** Trauma-based screen shake: events add trauma (0..1), it decays, offset ∝ trauma². */
export interface Shake {
  trauma: number;
  time: number;
}

export function createShake(): Shake {
  return { trauma: 0, time: 0 };
}

export function addTrauma(s: Shake, amount: number): void {
  s.trauma = Math.min(1, s.trauma + amount);
}

/** Advances time and decays trauma by `decay` per second. */
export function stepShake(s: Shake, dt: number, decay = 1.8): void {
  s.time += dt;
  s.trauma = Math.max(0, s.trauma - decay * dt);
}

/** Smooth pseudo-noise in [−1, 1] for one axis (`seed` picks the axis). */
export function shakeOffset(s: Shake, maxMeters: number, seed: number): number {
  const t = s.time * 23 + seed * 17.3;
  const n = Math.sin(t) * 0.6 + Math.sin(t * 2.3 + 1.7) * 0.3 + Math.sin(t * 4.1 + 0.4) * 0.1;
  return s.trauma * s.trauma * maxMeters * n;
}

/**
 * Writes the decimal digits of round(|value|) into `out` (most significant
 * first), at most out.length digits. Returns how many were written. No allocation.
 */
export function writeDigits(value: number, out: Uint8Array): number {
  let n = Math.min(Math.round(Math.abs(value)), 10 ** out.length - 1);
  let len = 0;
  do {
    out[len++] = n % 10;
    n = Math.floor(n / 10);
  } while (n > 0);
  // Reverse in place.
  for (let i = 0, j = len - 1; i < j; i++, j--) {
    const t = out[i] ?? 0;
    out[i] = out[j] ?? 0;
    out[j] = t;
  }
  return len;
}

/** Caps how many sounds of one kind play at once (PRD 6: at most 8 gunshots). */
export class VoiceLimiter {
  private readonly ends: Float64Array;

  constructor(readonly max: number) {
    this.ends = new Float64Array(max);
  }

  /** Starts a voice lasting `duration` at time `now` if a slot is free. */
  tryStart(now: number, duration: number): boolean {
    for (let i = 0; i < this.max; i++) {
      if ((this.ends[i] ?? 0) <= now) {
        this.ends[i] = now + duration;
        return true;
      }
    }
    return false;
  }

  active(now: number): number {
    let n = 0;
    for (let i = 0; i < this.max; i++) if ((this.ends[i] ?? 0) > now) n++;
    return n;
  }
}

/** Token bucket: allows `rate` events per second with bursts up to `burst`. */
export class RateLimiter {
  private tokens: number;
  private last = -Infinity;

  constructor(
    private readonly rate: number,
    private readonly burst: number,
  ) {
    this.tokens = burst;
  }

  take(now: number): boolean {
    if (this.last > -Infinity) this.tokens = Math.min(this.burst, this.tokens + (now - this.last) * this.rate);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** Kills closer together than this (s) keep a combo going. */
export const COMBO_GAP = 0.45;
/** The combo stops climbing here, so the pops never get shrill. */
export const COMBO_TOP = 9;

/** Next combo step after a kill `gap` seconds after the previous one: one higher, or back to 0. */
export function nextCombo(step: number, gap: number): number {
  return gap < COMBO_GAP ? Math.min(step + 1, COMBO_TOP) : 0;
}
