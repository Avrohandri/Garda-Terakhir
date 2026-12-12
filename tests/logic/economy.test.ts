import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data';
import { levelStars, starBonus } from '../../src/logic/economy';

const { enemies } = loadGameData();

describe('coins', () => {
  it('pay the star bonus per star', () => {
    expect([1, 2, 3].map((s) => starBonus(s, enemies.boss.starCoin))).toEqual([15, 30, 45]);
  });

  // Kills pay fractions of a coin that add up over a run, so the sum must never drift.
  it('use binary-exact fractions per ghost', () => {
    for (const [id, def] of Object.entries(enemies.types)) {
      expect(def.coin, id).toBeGreaterThan(0);
      expect(Number.isInteger(def.coin * 8), `${id}: ${def.coin}`).toBe(true);
    }
  });

  it('pay more for the dangerous ghosts than for the basic ones', () => {
    const { pocong, tuyul, babi, banaspati, genderuwo } = enemies.types;
    expect(tuyul.coin).toBeLessThan(pocong.coin);
    expect(babi.coin).toBeGreaterThan(pocong.coin);
    expect(banaspati.coin).toBeGreaterThan(pocong.coin);
    expect(genderuwo.coin).toBeGreaterThan(banaspati.coin);
  });

  it('a wiped squad still rates one star at worst, never zero', () => {
    expect(levelStars(0, 0)).toBe(1);
    expect(levelStars(1, 200)).toBe(1);
  });
});
