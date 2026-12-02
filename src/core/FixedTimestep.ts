/**
 * Fixed-timestep accumulator. Feed it real elapsed time each animation frame;
 * it tells you how many fixed simulation ticks to run and how far (alpha)
 * the renderer should interpolate between the last two simulation states.
 */
export class FixedTimestep {
  private accumulator = 0;

  constructor(
    /** Seconds per simulation tick, e.g. 1 / 60. */
    readonly step: number,
    /** Upper bound on ticks per frame, prevents the "spiral of death" after a stall. */
    private readonly maxSubSteps: number,
  ) {
    if (!(step > 0)) throw new Error(`FixedTimestep: step must be > 0, got ${step}`);
    if (!(maxSubSteps >= 1)) throw new Error(`FixedTimestep: maxSubSteps must be >= 1`);
  }

  /** Returns the number of ticks to simulate for `realDt` seconds of wall time. */
  advance(realDt: number): number {
    if (!(realDt > 0)) return 0; // ignores NaN, 0 and negative deltas
    this.accumulator += realDt;
    // Small epsilon so that exactly one step's worth of time counts as one tick
    // despite floating-point error (e.g. 1/60 accumulated three times).
    const ticks = Math.floor(this.accumulator / this.step + 1e-9);
    if (ticks > this.maxSubSteps) {
      // We fell too far behind: simulate the cap and drop the whole backlog
      // (dropping it exactly avoids float remainders that are almost one step).
      this.accumulator = 0;
      return this.maxSubSteps;
    }
    this.accumulator -= ticks * this.step;
    if (this.accumulator < 0) this.accumulator = 0;
    return ticks;
  }

  /** Interpolation factor in [0, 1) between the previous and current tick. */
  get alpha(): number {
    return this.accumulator / this.step;
  }

  reset(): void {
    this.accumulator = 0;
  }
}
