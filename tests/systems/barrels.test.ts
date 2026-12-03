import { describe, expect, it } from 'vitest';
import { GameEvent } from '../../src/core/EventQueue';
import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';
import { damageBarrel, spawnBarrel } from '../../src/systems/BarrelSystem';
import { spawnEnemy } from '../../src/systems/SpawnSystem';

const STEP = 1 / 60;

function setup(soldiers: number) {
  const data = loadGameData();
  data.tuning.sandbox.enabled = false;
  const game = new Game(data, 11);
  game.state.squadCount = soldiers;
  game.phase.transition('Playing');
  return game;
}

function run(game: Game, seconds: number) {
  const c = { rewards: 0, destroyed: 0, crashed: 0, lost: 0 };
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    game.tick(STEP);
    const e = game.events;
    for (let k = 0; k < e.length; k++) {
      if (e.type[k] === GameEvent.RewardGiven) c.rewards++;
      if (e.type[k] === GameEvent.BarrelDestroyed) c.destroyed++;
      if (e.type[k] === GameEvent.BarrelCrashed) {
        c.crashed++;
        c.lost += e.a[k] ?? 0;
      }
    }
    e.clear();
  }
  return c;
}

describe('M4 acceptance: rewards only when HP is gone', () => {
  it('shooting a Weapon Barrel to 0 HP upgrades pistol → SMG', () => {
    const game = setup(5);
    spawnBarrel(game, 0, -18, { kind: 'barrel', hp: 40, rewards: [{ type: 'weapon', id: 'smg' }] });
    const r = run(game, 3);
    expect(r.destroyed).toBe(1);
    expect(r.rewards).toBe(1);
    expect(game.state.weaponId).toBe('smg');
  });

  it('a damaged but unbroken barrel pays nothing', () => {
    const game = setup(1);
    const i = spawnBarrel(game, 0, -30, { kind: 'barrel', hp: 100, rewards: [{ type: 'soldiers', value: 5 }] });
    damageBarrel(game, i, 99);
    expect(game.state.squadCount).toBe(1);
    expect(game.barrels.list[i]!.given).toBe(0);
    damageBarrel(game, i, 1);
    expect(game.state.squadCount).toBe(6);
  });

  it('an unbroken barrel that reaches the squad breaks with no reward and costs 2 soldiers', () => {
    const game = setup(5);
    game.state.dmgMult = 0; // guns do nothing
    spawnBarrel(game, 0, -12, { kind: 'barrel', hp: 50, rewards: [{ type: 'weapon', id: 'minigun' }] });
    const r = run(game, 3);
    expect(r.crashed).toBe(1);
    expect(r.rewards).toBe(0);
    expect(game.state.squadCount).toBe(3);
    expect(game.state.weaponId).toBe('pistol');
  });

  it('a barrel crash can wipe out a small squad (Lose)', () => {
    const game = setup(2);
    game.state.dmgMult = 0;
    spawnBarrel(game, 0, -10, { kind: 'barricade', hp: 500, rewards: [] });
    run(game, 3);
    expect(game.state.squadCount).toBe(0);
    expect(game.phase.state).toBe('Lose');
  });

  it('dodging a barrel leaves the squad untouched', () => {
    const game = setup(1);
    game.state.dmgMult = 0;
    game.state.squadX = game.state.squadTargetX = 3.5;
    spawnBarrel(game, -3, -12, { kind: 'barrel', hp: 50, rewards: [{ type: 'soldiers', value: 5 }] });
    const r = run(game, 5);
    expect(r.crashed).toBe(0);
    expect(game.state.squadCount).toBe(1);
    expect(game.barrels.liveCount).toBe(0);
  });
});

describe('M4 acceptance: weapons never go down a tier', () => {
  it('an SMG barrel while holding a minigun gives +10% damage instead', () => {
    const game = setup(5);
    game.state.weaponId = 'minigun';
    spawnBarrel(game, 0, -18, { kind: 'barrel', hp: 30, rewards: [{ type: 'weapon', id: 'smg' }] });
    run(game, 2);
    expect(game.state.weaponId).toBe('minigun');
    expect(game.state.dmgMult).toBeCloseTo(1.1, 9);
  });
});

describe('M4: Reward Stack pays out at 66% / 33% / 0%', () => {
  it('gives each reward as its HP threshold is crossed', () => {
    const game = setup(1);
    const i = spawnBarrel(game, 0, -40, {
      kind: 'stack',
      hp: 300,
      rewards: [
        { type: 'weapon', id: 'smg' },
        { type: 'soldiers', value: 6 },
        { type: 'weapon', id: 'rifle' },
      ],
    });
    damageBarrel(game, i, 99);
    expect(game.state.weaponId).toBe('pistol');
    damageBarrel(game, i, 1); // 200 / 300 = 66.7%
    expect(game.state.weaponId).toBe('smg');
    damageBarrel(game, i, 100); // 33.3%
    expect(game.state.squadCount).toBe(7);
    expect(game.barrels.list[i]!.active).toBe(true);
    damageBarrel(game, i, 100); // 0%
    expect(game.state.weaponId).toBe('rifle');
    expect(game.barrels.list[i]!.active).toBe(false);
  });

  it('a stack that crashes keeps the rewards it already paid out but gives no more', () => {
    const game = setup(10);
    const i = spawnBarrel(game, 0, -12, {
      kind: 'stack',
      hp: 300,
      rewards: [
        { type: 'soldiers', value: 4 },
        { type: 'soldiers', value: 4 },
        { type: 'soldiers', value: 4 },
      ],
    });
    damageBarrel(game, i, 110); // first threshold only
    expect(game.state.squadCount).toBe(14);
    game.state.dmgMult = 0;
    const r = run(game, 3);
    expect(r.crashed).toBe(1);
    expect(game.state.squadCount).toBe(12);
  });
});

describe('M4: targeting barrels vs zombies', () => {
  it('soldiers shoot the nearest target, barrel or zombie', () => {
    const game = setup(10);
    spawnBarrel(game, 0, -10, { kind: 'barrel', hp: 30, rewards: [{ type: 'soldiers', value: 3 }] });
    spawnEnemy(game, 'walker', 0, -20);
    run(game, 2.5);
    expect(game.state.barrelsDestroyed).toBe(1);
    expect(game.state.kills).toBe(1);
    expect(game.state.squadCount).toBe(13);
  });

  it('the shotgun spreads 5 pellets and still breaks barrels', () => {
    const game = setup(4);
    game.state.weaponId = 'shotgun';
    spawnBarrel(game, 0, -12, { kind: 'barrel', hp: 120, rewards: [{ type: 'weapon', id: 'minigun' }] });
    run(game, 3);
    expect(game.state.weaponId).toBe('minigun');
  });
});
