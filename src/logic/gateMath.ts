/**
 * Math gates (PRD 4.3) and their rounding rules (PRD 3). Pure, no three.js.
 *
 * Design change vs PRD 4.3: gates can NOT be shot. Bullets pass through them;
 * only zombies and barrels are targets. Gate values are fixed when spawned.
 */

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
