import { describe, expect, it } from 'vitest';
import { ENEMY_KINDS } from '../../src/entities/Zombies';
import { pickLineup } from '../../src/logic/lineup';

/** Small deterministic PRNG (mulberry32) so failures can be replayed. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('pickLineup (lobby ghosts)', () => {
  it('picks four different ghosts and never the boss', () => {
    for (const boss of ENEMY_KINDS) {
      for (let seed = 1; seed <= 200; seed++) {
        const picks = pickLineup(ENEMY_KINDS, 4, boss, seeded(seed));
        expect(picks).toHaveLength(4);
        expect(new Set(picks).size).toBe(4);
        expect(picks).not.toContain(boss);
        for (const id of picks) expect(ENEMY_KINDS).toContain(id);
      }
    }
  });

  it('gives every other ghost a turn over many menus', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) for (const id of pickLineup(ENEMY_KINDS, 4, 'babi', seeded(seed))) seen.add(id);
    expect([...seen].sort()).toEqual(ENEMY_KINDS.filter((id) => id !== 'babi').sort());
  });

  it('fills every slot position with different ghosts across runs (not a fixed order)', () => {
    const firsts = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) firsts.add(pickLineup(ENEMY_KINDS, 4, 'pocong', seeded(seed))[0] as string);
    expect(firsts.size).toBe(ENEMY_KINDS.length - 1);
  });

  it('is repeatable for the same random source and leaves the input alone', () => {
    const input = [...ENEMY_KINDS];
    expect(pickLineup(input, 4, undefined, seeded(7))).toEqual(pickLineup(input, 4, undefined, seeded(7)));
    expect(input).toEqual([...ENEMY_KINDS]);
  });

  it('returns fewer when there are not enough items, and nothing for a zero count', () => {
    expect(pickLineup(['a', 'b'], 4, 'a')).toEqual(['b']);
    expect(pickLineup(ENEMY_KINDS, 0)).toEqual([]);
  });
});
