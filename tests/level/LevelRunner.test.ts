import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';
import { levelSchema } from '../../src/level/schema';

const level = levelSchema.parse({
  id: 1,
  scrollSpeed: 6,
  startSoldiers: 20,
  segments: [
    { z: 120, type: 'horde', enemy: 'kuntilanak', count: 1, lane: 1, perRow: 1, toughness: 1000 },
    { z: 150, type: 'obstacle', lane: -1, hp: 1e6 },
    { z: 200, type: 'bossArena', hp: 1000, enrage: false },
  ],
});

describe('LevelRunner', () => {
  it('zombies and static objects reach the squad at their authored z', () => {
    const game = new Game(loadGameData(), 1);
    game.startLevel(level);
    let runnerAt = 0;
    let obstacleAt = 0;
    while (game.phase.state === 'Playing') {
      game.state.squadTargetX = 0;
      game.tick(1 / 60);
      game.events.clear();
      const z = game.zombies;
      if (!runnerAt && z.alive[0] === 1 && (z.z[0] ?? -1) >= -5) runnerAt = game.state.distance;
      const b = game.barrels.list[0];
      if (!obstacleAt && b?.active && b.z >= -5) obstacleAt = game.state.distance;
    }
    expect(Math.abs(runnerAt - 120)).toBeLessThan(6);
    expect(Math.abs(obstacleAt - 150)).toBeLessThan(6);
    expect(game.state.distance).toBeCloseTo(200, 0);
    expect(game.phase.state).toBe('BossFight');
  });
});
