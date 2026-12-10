import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';
import { loadLevels } from '../../src/level';
import { runBonus } from '../../src/logic/upgrades';
import { applyRunResult, buyUpgrade, defaultSave, fitSaveToLevels, parseSave } from '../../src/save/SaveData';
import { SaveManager, type KeyValueStore } from '../../src/save/SaveManager';

const meta = loadGameData().meta;

class MemoryStore implements KeyValueStore {
  readonly items = new Map<string, string>();
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }
}

describe('SaveManager', () => {
  it('coins and upgrades survive a reload (M6 acceptance)', () => {
    const store = new MemoryStore();
    const first = new SaveManager(store);
    applyRunResult(first.data, { won: true, level: 1, coins: 300, stars: 3 }, 10);
    expect(buyUpgrade(first.data, 'damage', meta)).toBe(true);
    first.save();

    const reloaded = new SaveManager(store);
    expect(reloaded.data.coins).toBe(250);
    expect(reloaded.data.upgrades.damage).toBe(1);
    expect(reloaded.data.unlocked).toBe(2);
    expect(reloaded.data.stars['1']).toBe(3);
  });

  it('starts fresh from empty, corrupt or foreign data', () => {
    expect(parseSave(null)).toEqual(defaultSave());
    expect(parseSave('{not json')).toEqual(defaultSave());
    expect(parseSave('{"version": 99, "coins": 5}')).toEqual(defaultSave());
  });

  it('keeps the good fields when one is broken', () => {
    const s = parseSave(JSON.stringify({ ...defaultSave(), coins: 120, upgrades: 'oops', settings: { sound: false } }));
    expect(s.coins).toBe(120);
    expect(s.upgrades).toEqual({ soldiers: 0, damage: 0, fireRate: 0 });
    expect(s.settings).toEqual({ sound: false, music: true, vibration: true });
  });

  it('keeps working when storage is unavailable or full', () => {
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    const m = new SaveManager(broken);
    expect(m.data).toEqual(defaultSave());
    expect(m.save()).toBe(false);
    expect(new SaveManager(null).save()).toBe(false);
  });
});

describe('run results and upgrades', () => {
  it('a loss keeps its coins but unlocks nothing', () => {
    const s = defaultSave();
    applyRunResult(s, { won: false, level: 1, coins: 37, stars: 0 }, 10);
    expect(s).toMatchObject({ coins: 37, unlocked: 1, stars: {} });
  });

  it('wins unlock the next level up to the last one and keep the best stars', () => {
    const s = defaultSave();
    applyRunResult(s, { won: true, level: 10, coins: 0, stars: 2 }, 10);
    applyRunResult(s, { won: true, level: 10, coins: 0, stars: 1 }, 10);
    expect(s.unlocked).toBe(10);
    expect(s.stars['10']).toBe(2);
  });

  it('an old 10-level save fits the 6 levels: unlock clamped, stars of removed levels dropped', () => {
    const save = defaultSave();
    save.unlocked = 9;
    save.stars = { '1': 3, '6': 2, '7': 3, '10': 1 };
    expect(fitSaveToLevels(save, 6)).toBe(true);
    expect(save.unlocked).toBe(6);
    expect(save.stars).toEqual({ '1': 3, '6': 2 });
    expect(fitSaveToLevels(save, 6)).toBe(false);
  });

  it('buying needs enough coins and stops at the max level', () => {
    const s = defaultSave();
    s.coins = 49;
    expect(buyUpgrade(s, 'soldiers', meta)).toBe(false);
    expect(s.coins).toBe(49);
    s.coins = 10_000_000;
    let bought = 0;
    while (buyUpgrade(s, 'soldiers', meta)) bought++;
    expect(bought).toBe(meta.maxUpgradeLevel);
  });

  it('upgrades apply to the next run', () => {
    const game = new Game(loadGameData(), 1);
    game.bonus = runBonus({ soldiers: 2, damage: 4, fireRate: 0 }, meta);
    const level = loadLevels()[0]!;
    game.startLevel(level);
    expect(game.state.squadCount).toBe(level.startSoldiers + 2);
    expect(game.state.dmgMult).toBeCloseTo(1.2, 9);
    expect(game.state.rateMult).toBe(1);
  });
});
