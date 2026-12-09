import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';
import { loadLevels } from '../../src/level';
import { levelSchema } from '../../src/level/schema';
import { playLevel } from '../helpers/bot';

const levels = loadLevels();

describe('level data', () => {
  it('has levels 1–10, all valid', () => {
    expect(levels.map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('follows the PRD 5 zombie totals and level lengths', () => {
    const zombies = levels.map((l) => l.segments.reduce((n, s) => n + (s.type === 'horde' ? s.count : 0), 0));
    expect(zombies).toEqual([40, 55, 70, 90, 110, 130, 150, 220, 250, 300]);
    expect(levels.map((l) => l.segments.at(-1)?.z)).toEqual([300, 330, 360, 390, 420, 450, 480, 510, 540, 600]);
  });

  it('only level 10 has an enraging boss', () => {
    const enraging = levels.filter((l) => l.segments.some((s) => s.type === 'bossArena' && s.enrage));
    expect(enraging.map((l) => l.id)).toEqual([10]);
  });

  it('the schema rejects broken levels', () => {
    const l1 = levels[0]!;
    expect(levelSchema.safeParse(l1).success).toBe(true);
    expect(levelSchema.safeParse({ ...l1, segments: l1.segments.slice(0, -1) }).success).toBe(false);
    expect(levelSchema.safeParse({ ...l1, segments: [...l1.segments].reverse() }).success).toBe(false);
    const badGate = { z: 1, type: 'gatePair', left: { kind: 'squad', op: 'dmg', value: 2 }, right: {} };
    expect(levelSchema.safeParse({ ...l1, segments: [badGate, ...l1.segments] }).success).toBe(false);
  });
});

describe('every level is winnable (PRD 5)', () => {
  it.each(levels.map((l) => [l.id, l] as const))('level %i: a good run wins but is no walkover; in levels 1–3 a single wrong gate still reaches the boss', (_id, level) => {
    const good = playLevel(level);
    expect(good.won).toBe(true);
    expect(good.time).toBeLessThan(110);
    // The user found the game too easy: the boss lasts long enough to land blows.
    expect(good.bossTime).toBeGreaterThan(10);
    expect(good.squad).toBeLessThan(good.arena?.squad ?? 0);
    if (level.id > 3) return;
    const pairs = level.segments.filter((s) => s.type === 'gatePair').length;
    for (let i = 0; i < pairs; i++) {
      expect(playLevel(level, { wrongPairs: [i] }).arena?.squad ?? 0, `wrong pair ${i}`).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(levels.map((l) => [l.id, l] as const))('level %i: always picking the worse gate loses', (_id, level) => {
    expect(playLevel(level, { wrongPairs: [0, 1, 2, 3, 4, 5, 6], skipBarrels: true }).won).toBe(false);
  });

  it.each(levels.map((l) => [l.id, l] as const))('level %i: never moving wins from at most one spot', (_id, level) => {
    const wins = [-4.2, 0, 4.2].filter((x) => {
      const game = new Game(loadGameData(), 1);
      game.startLevel(level);
      for (let i = 0; i < 60 * 150 && game.phase.state !== 'Win' && game.phase.state !== 'Lose'; i++) {
        game.state.squadTargetX = x;
        game.events.clear();
        game.tick(1 / 60);
      }
      return game.phase.state === 'Win';
    });
    expect(wins.length).toBeLessThanOrEqual(1);
  });
});
