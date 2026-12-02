import { describe, expect, it } from 'vitest';
import { applyPowerGate, applySquadGate, gateLabel, isHarmful } from '../../src/logic/gateMath';

const MAX = 200;

describe('applySquadGate — every operation (PRD 4.3)', () => {
  it('+n adds', () => {
    expect(applySquadGate(1, 'add', 5, MAX)).toBe(6);
  });
  it('−n subtracts', () => {
    expect(applySquadGate(10, 'add', -3, MAX)).toBe(7);
  });
  it('×n multiplies', () => {
    expect(applySquadGate(7, 'mul', 3, MAX)).toBe(21);
  });
  it('÷n divides', () => {
    expect(applySquadGate(12, 'div', 2, MAX)).toBe(6);
  });
});

describe('applySquadGate — rounding rules (PRD 3)', () => {
  it('÷ rounds down', () => {
    expect(applySquadGate(7, 'div', 2, MAX)).toBe(3);
    expect(applySquadGate(10, 'div', 3, MAX)).toBe(3);
  });
  it('÷ never goes below 1', () => {
    expect(applySquadGate(1, 'div', 2, MAX)).toBe(1);
    expect(applySquadGate(3, 'div', 5, MAX)).toBe(1);
  });
  it('− may reach exactly 0 (instant loss) but never below', () => {
    expect(applySquadGate(5, 'add', -5, MAX)).toBe(0);
    expect(applySquadGate(3, 'add', -12, MAX)).toBe(0);
  });
  it('+ and × are capped at maxSoldiers', () => {
    expect(applySquadGate(195, 'add', 10, MAX)).toBe(200);
    expect(applySquadGate(80, 'mul', 3, MAX)).toBe(200);
  });
  it('× with a fractional factor rounds down', () => {
    expect(applySquadGate(5, 'mul', 1.5, MAX)).toBe(7);
  });
  it('ignores a ÷0 gate instead of exploding', () => {
    expect(applySquadGate(5, 'div', 0, MAX)).toBe(5);
  });
});

describe('applyPowerGate', () => {
  it('+20% DMG, −20% DMG and ×1.5 RATE stack multiplicatively', () => {
    const m = { dmgMult: 1, rateMult: 1 };
    applyPowerGate(m, 'dmg', 20);
    expect(m.dmgMult).toBeCloseTo(1.2, 9);
    applyPowerGate(m, 'dmg', -20);
    expect(m.dmgMult).toBeCloseTo(0.96, 9);
    applyPowerGate(m, 'rate', 1.5);
    expect(m.rateMult).toBeCloseTo(1.5, 9);
  });
});

describe('colors and labels', () => {
  it('marks harmful gates red', () => {
    expect(isHarmful({ kind: 'squad', op: 'add', value: -3 })).toBe(true);
    expect(isHarmful({ kind: 'squad', op: 'add', value: 0 })).toBe(false);
    expect(isHarmful({ kind: 'squad', op: 'add', value: 5 })).toBe(false);
    expect(isHarmful({ kind: 'squad', op: 'mul', value: 2 })).toBe(false);
    expect(isHarmful({ kind: 'squad', op: 'div', value: 2 })).toBe(true);
    expect(isHarmful({ kind: 'power', op: 'dmg', value: -20 })).toBe(true);
    expect(isHarmful({ kind: 'power', op: 'rate', value: 1.5 })).toBe(false);
  });

  it('always shows an operator symbol (accessibility)', () => {
    expect(gateLabel({ kind: 'squad', op: 'add', value: 5 })).toBe('+5');
    expect(gateLabel({ kind: 'squad', op: 'add', value: -12 })).toBe('−12');
    expect(gateLabel({ kind: 'squad', op: 'add', value: 0 })).toBe('+0');
    expect(gateLabel({ kind: 'squad', op: 'mul', value: 3 })).toBe('×3');
    expect(gateLabel({ kind: 'squad', op: 'div', value: 2 })).toBe('÷2');
    expect(gateLabel({ kind: 'power', op: 'dmg', value: 20 })).toBe('+20% DMG');
    expect(gateLabel({ kind: 'power', op: 'rate', value: 1.5 })).toBe('×1.5 RATE');
  });
});
