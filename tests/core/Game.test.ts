import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';

const STEP = 1 / 60;

describe('Game', () => {
  it('does not scroll while in the Menu phase', () => {
    const game = new Game(loadGameData());
    game.tick(STEP);
    expect(game.state.distance).toBe(0);
  });

  it('scrolls scrollSpeed meters per second while Playing', () => {
    const game = new Game(loadGameData());
    game.phase.transition('Playing');
    for (let i = 0; i < 60; i++) game.tick(STEP);
    expect(game.state.distance).toBeCloseTo(game.tuning.world.scrollSpeed, 6);
    expect(game.state.time).toBeCloseTo(1, 6);
  });

  it('keeps prevDistance one tick behind for render interpolation', () => {
    const game = new Game(loadGameData());
    game.phase.transition('Playing');
    game.tick(STEP);
    game.tick(STEP);
    const speed = game.tuning.world.scrollSpeed;
    expect(game.state.prevDistance).toBeCloseTo(speed * STEP, 9);
    expect(game.state.distance).toBeCloseTo(speed * STEP * 2, 9);
  });

  it('freezes the world while paused', () => {
    const game = new Game(loadGameData());
    game.phase.transition('Playing');
    game.tick(STEP);
    game.state.paused = true;
    const before = game.state.distance;
    game.tick(STEP);
    expect(game.state.distance).toBe(before);
    expect(game.state.prevDistance).toBe(before);
  });
});
