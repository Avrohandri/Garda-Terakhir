import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';
import { loadLevels } from '../../src/level';
import { levelStars } from '../../src/logic/economy';
import { damageBoss, spawnBoss } from '../../src/systems/BossSystem';

const STEP = 1 / 60;

function arena(soldiers: number, hp: number, enrage = false) {
  const game = new Game(loadGameData(), 3);
  game.phase.transition('Playing');
  game.state.squadCount = game.state.peakSquad = soldiers;
  spawnBoss(game, hp, enrage);
  return game;
}
const run = (game: Game, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) game.tick(STEP);
};

describe('boss arena', () => {
  it('the road stops when the boss appears', () => {
    const game = arena(5, 1e6);
    run(game, 2);
    expect(game.phase.state).toBe('BossFight');
    expect(game.state.distance).toBe(0);
  });

  it('killing the boss wins: 100 coins + 100 per star', () => {
    const game = arena(30, 999);
    run(game, 10);
    expect(game.phase.state).toBe('Win');
    expect(game.state.stars).toBe(3);
    expect(game.state.coins).toBe(400);
  });

  it('each blow costs 5 soldiers, every 1.5 s, until the squad is gone', () => {
    const game = arena(12, 1e6);
    run(game, 60);
    expect(game.phase.state).toBe('Lose');
    expect(game.state.squadCount).toBe(0);
  });

  it('only an enraging boss speeds up below 30% HP', () => {
    for (const enrage of [true, false]) {
      const game = arena(1, 1000, enrage);
      damageBoss(game, 690);
      expect(game.boss.enraged).toBe(false);
      damageBoss(game, 20);
      expect(game.boss.enraged).toBe(enrage);
    }
  });

  it('restarting mid-fight replays the same level from the start', () => {
    const game = new Game(loadGameData(), 3);
    game.startLevel(loadLevels()[3]!);
    spawnBoss(game, 100, false);
    game.restart();
    expect(game.phase.state).toBe('Playing');
    expect(game.boss.active).toBe(false);
    expect(game.state.level).toBe(4);
  });
});

describe('levelStars (PRD 4.6)', () => {
  it('1 = won, 2 = kept half of the peak, 3 = kept 80%', () => {
    expect([levelStars(49, 100), levelStars(50, 100), levelStars(79, 100), levelStars(80, 100)]).toEqual([1, 2, 2, 3]);
  });
});
