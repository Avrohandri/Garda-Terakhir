import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/Game';
import { bossIndexForLevel, loadGameData } from '../../src/data';
import { loadLevels } from '../../src/level';
import { levelSchema } from '../../src/level/schema';
import { playLevel } from '../helpers/bot';

const levels = loadLevels();

describe('level data', () => {
  // User (Dec 2026): "make it 6 levels".
  it('has levels 1–6, all valid', () => {
    expect(levels.map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  // User (Dec 2026): "too few ghosts, the squad is OP — add more, like the ads". Bullets now carry
  // overkill damage into the next ghost, so hordes ~3x bigger can still be mowed down.
  it('has the ghost totals and level lengths (hordes of ~1000 per level, ~15–30x the PRD 5 counts)', () => {
    const zombies = levels.map((l) => l.segments.reduce((n, s) => n + (s.type === 'horde' ? s.count : 0), 0));
    expect(zombies).toEqual([555, 1041, 1308, 1086, 959, 1338]);
    expect(levels.map((l) => l.segments.at(-1)?.z)).toEqual([300, 360, 420, 480, 540, 600]);
  });

  // User: "every power-up (+5 etc.) must have ghosts in the way".
  it('every reward is guarded by a horde arriving just before it', () => {
    for (const l of levels) {
      for (const s of l.segments) {
        const reward =
          (s.type === 'gatePair' && [s.left, s.right].some((g) => g.kind === 'power' || g.op === 'mul' || (g.op === 'add' && g.value > 0))) ||
          s.type === 'barrel' ||
          s.type === 'rewardStack';
        if (!reward) continue;
        const guarded = l.segments.some((h) => h.type === 'horde' && h.z >= s.z - 12 && h.z <= s.z - 2);
        expect(guarded, `level ${l.id}: ${s.type} at ${s.z}`).toBe(true);
      }
    }
  });

  // User: "too many power-ups early on" and "too few ghosts".
  it('starts lean: no squad gate before 100 m adds more than 4', () => {
    for (const l of levels) {
      for (const s of l.segments) {
        if (s.type !== 'gatePair' || s.z >= 100) continue;
        for (const g of [s.left, s.right]) if (g.kind === 'squad' && g.op === 'add') expect(g.value, `level ${l.id} at ${s.z}`).toBeLessThanOrEqual(4);
      }
    }
  });

  // User: "still too empty, make the ghosts varied".
  it('mixes ghost kinds: 3 in level 1, then one new kind per level until all 6 (babi ngepet from level 2)', () => {
    const kinds = levels.map((l) => new Set(l.segments.flatMap((s) => (s.type === 'horde' ? [s.enemy] : []))).size);
    expect(kinds).toEqual([3, 4, 5, 6, 6, 6]);
    expect(levels[1]?.segments.some((s) => s.type === 'horde' && s.enemy === 'babi')).toBe(true);
  });

  it('never leaves more than 20 m of road without ghosts, starting at 10 m', () => {
    for (const l of levels) {
      const marks = [0, ...l.segments.filter((s) => s.type === 'horde').map((s) => s.z), (l.segments.at(-1)?.z ?? 0) - 12];
      expect(marks[1], `level ${l.id} first ghosts`).toBeLessThanOrEqual(10);
      for (let i = 1; i < marks.length; i++) expect((marks[i] ?? 0) - (marks[i - 1] ?? 0), `level ${l.id} after ${marks[i - 1]} m`).toBeLessThanOrEqual(20);
    }
  });

  it('has a different giant boss every level, ending with Genderuwo', () => {
    const bosses = loadGameData().enemies.bosses;
    expect(levels.map((l) => bosses[bossIndexForLevel(l.id, bosses.length)]?.id)).toEqual(['pocong', 'kuntilanak', 'tuyul', 'banaspati', 'babi', 'genderuwo']);
  });

  it('only the last level (6) has an enraging boss', () => {
    const enraging = levels.filter((l) => l.segments.some((s) => s.type === 'bossArena' && s.enrage));
    expect(enraging.map((l) => l.id)).toEqual([6]);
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
  // Levels 1–2 forgive one wrong gate; from level 3 on (user: "harder from the start") a bad pick can cost the run.
  it.each(levels.map((l) => [l.id, l] as const))('level %i: a good run wins but is no walkover; in levels 1–2 a single wrong gate still reaches the boss', (_id, level) => {
    const good = playLevel(level);
    expect(good.won).toBe(true);
    expect(good.time).toBeLessThan(110);
    // The user found the game too easy: the boss lasts long enough to land blows.
    expect(good.bossTime).toBeGreaterThan(10);
    expect(good.squad).toBeLessThan(good.arena?.squad ?? 0);
    if (level.id > 2) return;
    const pairs = level.segments.filter((s) => s.type === 'gatePair').length;
    for (let i = 0; i < pairs; i++) {
      expect(playLevel(level, { wrongPairs: [i] }).arena?.squad ?? 0, `wrong pair ${i}`).toBeGreaterThanOrEqual(3);
    }
  });

  // Hordes past the pool size would silently lose ghosts.
  it.each(levels.map((l) => [l.id, l] as const))('level %i: the ghost pool never fills up', (_id, level) => {
    let most = 0;
    let cap = 0;
    playLevel(level, {
      onTick: (game) => {
        most = Math.max(most, game.zombies.liveCount);
        cap = game.tuning.combat.maxZombies;
      },
    });
    expect(most).toBeGreaterThan(100);
    expect(most).toBeLessThan(cap);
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
