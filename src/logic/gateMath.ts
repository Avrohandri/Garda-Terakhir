/** Math gates (PRD 4.3) and their rounding rules (PRD 3). Pure, no three.js. */

/** Squad gates change N; power gates change the damage / fire-rate multipliers. */
export type GateKind = 'squad' | 'power';
/**
 * Squad: `add` (value may be negative, i.e. −n), `mul` (×n), `div` (÷n).
 * Power: `dmg` (value = percent, e.g. 20 or −20), `rate` (value = multiplier, e.g. 1.5).
 */
export type GateOp = 'add' | 'mul' | 'div' | 'dmg' | 'rate';

export interface GateSpec {
  kind: GateKind;
  op: GateOp;
  value: number;
  /** Only `add` gates can be shot (PRD 4.3: × and ÷ are static). */
  shootable?: boolean;
  /** Highest value shooting can raise an `add` gate to. */
  maxValue?: number;
}

/**
 * New squad size after passing a squad gate (PRD 3 rounding rules):
 * − may reach 0 (instant loss); ÷ rounds down with a minimum of 1;
 * + and × are capped at `maxSoldiers`.
 */
export function applySquadGate(n: number, op: GateOp, value: number, maxSoldiers: number): number {
  switch (op) {
    case 'add':
      return Math.max(0, Math.min(maxSoldiers, Math.floor(n + value)));
    case 'mul':
      return Math.max(0, Math.min(maxSoldiers, Math.floor(n * value)));
    case 'div':
      if (!(value > 0)) return n;
      return Math.min(maxSoldiers, Math.max(1, Math.floor(n / value)));
    default:
      return n;
  }
}

export interface PowerMultipliers {
  dmgMult: number;
  rateMult: number;
}

/** Applies a power gate to the squad's multipliers (writes into `m`). */
export function applyPowerGate(m: PowerMultipliers, op: GateOp, value: number): PowerMultipliers {
  if (op === 'dmg') m.dmgMult = Math.max(0.05, m.dmgMult * (1 + value / 100));
  else if (op === 'rate' && value > 0) m.rateMult *= value;
  return m;
}

/** Can bullets still change this gate? (Only then does it absorb bullets.) */
export function canBeRaised(spec: GateSpec, maxValue: number): boolean {
  return spec.kind === 'squad' && spec.op === 'add' && spec.shootable === true && spec.value < maxValue;
}

export interface ShotResult {
  value: number;
  /** Leftover damage toward the next +1 step. */
  accum: number;
  /** True when the value crossed from negative to ≥ 0 (red → blue). */
  flipped: boolean;
}

/**
 * Shooting an `add` gate: every `stepHP` damage raises the value by 1, up to
 * `maxValue` (PRD 4.3). Writes into `out` to avoid allocation.
 */
export function shootGate(
  out: ShotResult,
  value: number,
  accum: number,
  damage: number,
  stepHP: number,
  maxValue: number,
): ShotResult {
  out.flipped = false;
  if (value >= maxValue || !(stepHP > 0)) {
    out.value = value;
    out.accum = accum;
    return out;
  }
  let total = accum + Math.max(0, damage);
  const steps = Math.floor(total / stepHP + 1e-9);
  total -= steps * stepHP;
  const next = Math.min(maxValue, value + steps);
  out.value = next;
  out.accum = next >= maxValue ? 0 : Math.max(0, total);
  out.flipped = value < 0 && next >= 0;
  return out;
}

/** Red (harmful) or blue (helpful) — PRD 4.3 colors. */
export function isHarmful(spec: Pick<GateSpec, 'kind' | 'op' | 'value'>): boolean {
  switch (spec.op) {
    case 'add':
    case 'dmg':
      return spec.value < 0;
    case 'mul':
    case 'rate':
      return spec.value < 1;
    case 'div':
      return spec.value > 1;
    default:
      return false;
  }
}

/** Gate label. Always uses a symbol (+ − × ÷), never color alone (PRD 6 accessibility). */
export function gateLabel(spec: Pick<GateSpec, 'kind' | 'op' | 'value'>): string {
  const v = spec.value;
  switch (spec.op) {
    case 'add':
      return v < 0 ? `−${Math.abs(v)}` : `+${v}`;
    case 'mul':
      return `×${v}`;
    case 'div':
      return `÷${v}`;
    case 'dmg':
      return `${v < 0 ? '−' : '+'}${Math.abs(v)}% DMG`;
    case 'rate':
      return `×${v} RATE`;
    default:
      return String(v);
  }
}

/** Value delta preview, used by tests and (later) the UI. */
export function previewSquad(n: number, spec: GateSpec, maxSoldiers: number): number {
  return spec.kind === 'squad' ? applySquadGate(n, spec.op, spec.value, maxSoldiers) : n;
}
