import { describe, expect, it } from 'vitest';
import { GameEvent } from '../../src/core/EventQueue';
import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';
import { spawnEnemy, spawnHorde } from '../../src/systems/SpawnSystem';

const STEP = 1 / 60;

function setup(soldiers: number) {
  const data = loadGameData();
  data.tuning.sandbox.enabled = false;
  const game = new Game(data, 123);
  game.state.squadCount = soldiers;
  game.phase.transition('Playing');
  return game;
}

/** Runs the sim, draining events like the renderer would; returns event counts. */
function run(game: Game, seconds: number) {
  const counts = { killed: 0, contact: 0, hits: 0, maxBullets: 0, maxZombies: 0 };
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    game.tick(STEP);
    const e = game.events;
    for (let k = 0; k < e.length; k++) {
      if (e.type[k] === GameEvent.ZombieKilled) counts.killed++;
      else if (e.type[k] === GameEvent.ZombieContact) counts.contact++;
      else if (e.type[k] === GameEvent.BulletHit) counts.hits++;
    }
    e.clear();
    counts.maxBullets = Math.max(counts.maxBullets, game.bullets.liveCount);
    counts.maxZombies = Math.max(counts.maxZombies, game.zombies.liveCount);
  }
  return counts;
}

describe('M2 acceptance: shooting & Walkers', () => {
  it('a 20-soldier pistol squad shoots down a block of 50 Walkers before they arrive', () => {
    const game = setup(20);
    expect(spawnHorde(game, 'walker', 50, 0, -40, 5, 1.0, 0)).toBe(50);
    const r = run(game, 12);
    expect(r.killed).toBe(50);
    expect(r.contact).toBe(0);
    expect(game.zombies.liveCount).toBe(0);
    expect(game.state.squadCount).toBe(20);
    expect(game.state.kills).toBe(50);
    expect(game.state.coins).toBe(50); // 1 coin per Walker (PRD 4.5)
  });

  it('a lone pistol soldier needs 2 hits per Walker (10 dmg vs 20 HP)', () => {
    const game = setup(1);
    spawnEnemy(game, 'walker', 0, -18);
    const r = run(game, 3);
    expect(r.killed).toBe(1);
    expect(r.hits).toBe(2);
  });

  it('Walker contact kills the Walker and costs one soldier', () => {
    const game = setup(5);
    game.state.weaponId = 'pistol';
    game.state.dmgMult = 0; // guns do nothing so the Walkers reach the squad
    spawnHorde(game, 'walker', 3, 0, -10, 3, 0.8, 0);
    const r = run(game, 4);
    expect(r.contact).toBe(3);
    expect(game.state.squadCount).toBe(2);
    expect(game.zombies.liveCount).toBe(0);
  });

  it('losing the last soldier switches to Lose and freezes the sim', () => {
    const game = setup(1);
    game.state.dmgMult = 0;
    spawnEnemy(game, 'walker', 0, -8);
    run(game, 3);
    expect(game.state.squadCount).toBe(0);
    expect(game.phase.state).toBe('Lose');
    const d = game.state.distance;
    run(game, 1);
    expect(game.state.distance).toBe(d);
  });

  it('restart() brings back a fresh run', () => {
    const game = setup(1);
    game.state.dmgMult = 0;
    spawnEnemy(game, 'walker', 0, -8);
    run(game, 3);
    game.restart();
    expect(game.phase.state).toBe('Playing');
    expect(game.state.squadCount).toBe(1);
    expect(game.zombies.liveCount).toBe(0);
    expect(game.bullets.liveCount).toBe(0);
  });

  it('steering out of the way avoids contact', () => {
    const game = setup(1);
    game.state.dmgMult = 0;
    spawnHorde(game, 'walker', 4, -3, -30, 2, 0.8, 0); // left lane
    game.state.squadX = game.state.squadTargetX = 3.5; // squad far right
    const r = run(game, 6);
    expect(r.contact).toBe(0);
    expect(game.state.squadCount).toBe(1);
  });

  it('respects pool caps under a minigun storm (≤ 600 bullets, ≤ 300 zombies)', () => {
    const game = setup(200);
    game.state.weaponId = 'minigun';
    for (let k = 0; k < 10; k++) spawnHorde(game, 'walker', 40, 0, -50 - k * 8, 8, 0.9);
    const r = run(game, 6);
    expect(r.maxBullets).toBeLessThanOrEqual(600);
    expect(r.maxZombies).toBeLessThanOrEqual(300);
    expect(r.maxBullets).toBeGreaterThan(300);
  });

  it('hits a Walker off to the side by leading the shot (bullets fly straight)', () => {
    const game = setup(1);
    spawnEnemy(game, 'walker', 2.5, -14); // inside the ±25° cone, off to the side
    const r = run(game, 2);
    expect(r.killed).toBe(1);
  });

  it('ignores Walkers outside the cone (beside the squad)', () => {
    const game = setup(1);
    const i = spawnEnemy(game, 'walker', 4, -1.5);
    game.tick(STEP);
    expect(game.bullets.target.slice(0, game.bullets.highWater).includes(i)).toBe(false);
  });

  it('Walkers that pass beside the squad despawn behind the camera', () => {
    const game = setup(1);
    game.state.dmgMult = 0;
    game.state.squadX = game.state.squadTargetX = -3.5;
    spawnEnemy(game, 'walker', 4, -5);
    run(game, 4);
    expect(game.zombies.liveCount).toBe(0);
    expect(game.state.squadCount).toBe(1);
  });
});
