import { describe, expect, it } from 'vitest';
import { GameEvent } from '../../src/core/EventQueue';
import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';
import { spawnGatePair, spawnSingleGate } from '../../src/systems/GateSystem';
import { spawnEnemy } from '../../src/systems/SpawnSystem';

const STEP = 1 / 60;

function setup(soldiers: number) {
  const data = loadGameData();
  data.tuning.sandbox.enabled = false;
  const game = new Game(data, 7);
  game.state.squadCount = soldiers;
  game.phase.transition('Playing');
  return game;
}

function run(game: Game, seconds: number) {
  const counts = { passed: 0, flipped: 0 };
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    game.tick(STEP);
    const e = game.events;
    for (let k = 0; k < e.length; k++) {
      if (e.type[k] === GameEvent.GatePassed) counts.passed++;
      if (e.type[k] === GameEvent.GateFlipped) counts.flipped++;
    }
    e.clear();
  }
  return counts;
}

function steerTo(game: Game, x: number) {
  game.state.squadX = game.state.squadTargetX = x;
}

describe('M3 acceptance: gate pairs', () => {
  it('passing the left gate applies it exactly once and removes the right gate', () => {
    const game = setup(1);
    game.state.dmgMult = 0; // no shooting the gates in this test
    spawnGatePair(game, -12, { kind: 'squad', op: 'add', value: 5 }, { kind: 'squad', op: 'add', value: -3 });
    steerTo(game, -2);
    const r = run(game, 4);
    expect(r.passed).toBe(1);
    expect(game.state.squadCount).toBe(6);
    expect(game.gates.liveCount).toBe(0);
  });

  it('passing the right gate applies the right gate only', () => {
    const game = setup(10);
    game.state.dmgMult = 0;
    spawnGatePair(game, -12, { kind: 'squad', op: 'mul', value: 2 }, { kind: 'squad', op: 'div', value: 2 });
    steerTo(game, 2);
    run(game, 4);
    expect(game.state.squadCount).toBe(5);
  });

  it('× and ÷ use the PRD rounding when passed', () => {
    const game = setup(7);
    spawnGatePair(game, -12, { kind: 'squad', op: 'div', value: 2 }, { kind: 'squad', op: 'div', value: 2 });
    run(game, 4);
    expect(game.state.squadCount).toBe(3); // floor(7 / 2)
  });

  it('a − gate that empties the squad is an instant loss', () => {
    const game = setup(3);
    game.state.dmgMult = 0;
    spawnGatePair(game, -12, { kind: 'squad', op: 'add', value: -12 }, { kind: 'squad', op: 'add', value: -12 });
    run(game, 4);
    expect(game.state.squadCount).toBe(0);
    expect(game.phase.state).toBe('Lose');
  });

  it('power gates change the damage / fire-rate multipliers', () => {
    const game = setup(1);
    spawnGatePair(game, -12, { kind: 'power', op: 'dmg', value: 20 }, { kind: 'power', op: 'rate', value: 1.5 });
    steerTo(game, -2);
    run(game, 4);
    expect(game.state.dmgMult).toBeCloseTo(1.2, 9);
    expect(game.state.rateMult).toBe(1);
  });
});

describe('M3 acceptance: single gate', () => {
  it('applies only when the squad center goes through its width', () => {
    const hit = setup(10);
    hit.state.dmgMult = 0;
    spawnSingleGate(hit, -12, 3, { kind: 'squad', op: 'add', value: -4 });
    steerTo(hit, 3);
    run(hit, 4);
    expect(hit.state.squadCount).toBe(6);

    const miss = setup(10);
    miss.state.dmgMult = 0;
    spawnSingleGate(miss, -12, 3, { kind: 'squad', op: 'add', value: -4 });
    steerTo(miss, -3);
    run(miss, 4);
    expect(miss.state.squadCount).toBe(10);
    expect(miss.gates.liveCount).toBe(0); // despawned behind the camera
  });
});

describe('M3 acceptance: shooting gates (+1 per 15 damage)', () => {
  it('one pistol soldier raises a −3 shootable gate by +1 per 15 damage', () => {
    const game = setup(1);
    const [left] = spawnGatePair(
      game,
      -20,
      { kind: 'squad', op: 'add', value: -3, shootable: true, maxValue: 5 },
      { kind: 'squad', op: 'add', value: -3 },
    );
    steerTo(game, -2.25);
    const gate = game.gates.list[left]!;
    // Run until 3 hits have landed: 30 damage → +2.
    let hits = 0;
    for (let i = 0; i < 600 && hits < 3; i++) {
      game.tick(STEP);
      for (let k = 0; k < game.events.length; k++) if (game.events.type[k] === GameEvent.BulletHit) hits++;
      game.events.clear();
    }
    expect(hits).toBe(3);
    expect(gate.value).toBe(-1);
    expect(gate.accum).toBeCloseTo(0, 6);
  });

  it('enough fire washes a red gate blue (−5 → positive) and the squad gains soldiers', () => {
    const game = setup(20);
    spawnGatePair(
      game,
      -40,
      { kind: 'squad', op: 'add', value: -5, shootable: true, maxValue: 5 },
      { kind: 'squad', op: 'add', value: -5, shootable: true, maxValue: 5 },
    );
    steerTo(game, -2.5);
    const r = run(game, 8);
    expect(r.flipped).toBeGreaterThanOrEqual(1);
    expect(r.passed).toBe(1);
    expect(game.state.squadCount).toBe(25); // gate maxed at +5
  });

  it('× and ÷ gates are static: bullets pass through without changing them', () => {
    const game = setup(20);
    const [l, r] = spawnGatePair(game, -15, { kind: 'squad', op: 'div', value: 2, shootable: true }, { kind: 'squad', op: 'mul', value: 2 });
    run(game, 1);
    expect(game.gates.list[l]!.value).toBe(2);
    expect(game.gates.list[r]!.value).toBe(2);
    expect(game.gates.list[l]!.lastHit).toBe(-1);
  });

  it('a maxed gate stops absorbing bullets, so zombies behind it get shot', () => {
    const game = setup(10);
    spawnGatePair(
      game,
      -10,
      { kind: 'squad', op: 'add', value: 5, shootable: true, maxValue: 5 },
      { kind: 'squad', op: 'add', value: 5, shootable: true, maxValue: 5 },
    );
    spawnEnemy(game, 'walker', 0, -16);
    run(game, 1.2);
    expect(game.state.kills).toBe(1);
  });

  it('a raisable gate soaks up fire meant for zombies behind it (risk vs reward)', () => {
    const game = setup(1);
    spawnGatePair(
      game,
      -10,
      { kind: 'squad', op: 'add', value: -5, shootable: true, maxValue: 5 },
      { kind: 'squad', op: 'add', value: -5, shootable: true, maxValue: 5 },
    );
    spawnEnemy(game, 'walker', 0.3, -16);
    run(game, 1);
    expect(game.state.kills).toBe(0);
  });
});
