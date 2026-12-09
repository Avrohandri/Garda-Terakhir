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
  const counts = { passed: 0, hits: 0 };
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    game.tick(STEP);
    const e = game.events;
    for (let k = 0; k < e.length; k++) {
      if (e.type[k] === GameEvent.GatePassed) counts.passed++;
      if (e.type[k] === GameEvent.BulletHit) counts.hits++;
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

describe('Gates are NOT shootable (design change vs PRD 4.3)', () => {
  it('a squad firing into a gate pair never changes the gate values', () => {
    const game = setup(30);
    const [l, r] = spawnGatePair(game, -20, { kind: 'squad', op: 'add', value: -5 }, { kind: 'squad', op: 'mul', value: 2 });
    run(game, 1.5);
    expect(game.gates.list[l]!.value).toBe(-5);
    expect(game.gates.list[r]!.value).toBe(2);
  });

  it('bullets fly through gates and kill the zombies behind them', () => {
    const game = setup(10);
    spawnGatePair(game, -10, { kind: 'squad', op: 'add', value: -5 }, { kind: 'squad', op: 'add', value: -5 });
    spawnEnemy(game, 'pocong', 0.3, -16);
    run(game, 1.2);
    expect(game.state.kills).toBe(1);
  });

  it('with only a gate ahead, nothing is hit (gates are not targets)', () => {
    const game = setup(5);
    spawnGatePair(game, -15, { kind: 'squad', op: 'add', value: 3 }, { kind: 'squad', op: 'add', value: -3 });
    const r = run(game, 1);
    expect(r.hits).toBe(0);
  });
});
