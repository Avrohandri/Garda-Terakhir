import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';
import { formationHalfWidth, visibleSoldierCount } from '../../src/logic/formation';
import type { InputSource } from '../../src/systems/InputSystem';

const STEP = 1 / 60;

class FakeInput implements InputSource {
  drag = 0;
  keyAxis = 0;
  consumeDragMeters(): number {
    const d = this.drag;
    this.drag = 0;
    return d;
  }
}

function setup(count = 1) {
  const data = loadGameData();
  data.tuning.sandbox.enabled = false; // steering only: no zombies
  const game = new Game(data);
  const input = new FakeInput();
  game.input = input;
  game.state.squadCount = count;
  game.phase.transition('Playing');
  return { game, input };
}

function run(game: Game, seconds: number) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) game.tick(STEP);
}

describe('Squad steering', () => {
  it('starts with startSoldiers at the road center', () => {
    const game = new Game(loadGameData());
    expect(game.state.squadCount).toBe(1);
    expect(game.state.squadX).toBe(0);
  });

  it('drag is relative and the squad eases toward it smoothly', () => {
    const { game, input } = setup();
    input.drag = 2;
    game.tick(STEP);
    expect(game.state.squadTargetX).toBeCloseTo(2, 9);
    expect(game.state.squadX).toBeGreaterThan(0);
    expect(game.state.squadX).toBeLessThan(0.5); // no teleport
    run(game, 0.6);
    expect(game.state.squadX).toBeCloseTo(2, 2);
  });

  it('keyboard moves the target at keyboardSpeed (8 m/s)', () => {
    const { game, input } = setup();
    input.keyAxis = 1;
    run(game, 0.25);
    expect(game.state.squadTargetX).toBeCloseTo(2, 6);
    input.keyAxis = -1;
    run(game, 0.5);
    expect(game.state.squadTargetX).toBeCloseTo(-2, 6);
  });

  it('never lets any soldier leave the road, for every N from 1 to 200', () => {
    const { game, input } = setup();
    const road = game.tuning.world.roadWidth / 2;
    for (let n = 1; n <= 200; n++) {
      game.state.squadCount = n;
      input.drag = n % 2 ? 50 : -50; // slam to alternating edges
      run(game, 0.5);
      const visible = visibleSoldierCount(n, game.tuning.squad.maxVisibleSoldiers);
      const half = formationHalfWidth(game.formation, visible);
      expect(Math.abs(game.state.squadX) + half).toBeLessThanOrEqual(road + 1e-9);
    }
  });

  it('pulls the squad back inside when it grows while at the edge', () => {
    const { game, input } = setup(1);
    input.drag = 50;
    run(game, 1);
    const atEdge = game.state.squadX;
    game.state.squadCount = 60;
    run(game, 1);
    expect(game.state.squadX).toBeLessThan(atEdge);
    const half = formationHalfWidth(game.formation, 60);
    expect(game.state.squadX + half).toBeLessThanOrEqual(game.tuning.world.roadWidth / 2 + 1e-9);
  });

  it('clamps N to [0, maxSoldiers]', () => {
    const { game } = setup(500);
    game.tick(STEP);
    expect(game.state.squadCount).toBe(200);
  });

  it('ignores input while paused', () => {
    const { game, input } = setup();
    game.state.paused = true;
    input.keyAxis = 1;
    run(game, 0.5);
    expect(game.state.squadX).toBe(0);
  });
});
