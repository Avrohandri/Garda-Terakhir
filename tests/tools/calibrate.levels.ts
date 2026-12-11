/// <reference types="node" />
/**
 * Level calibration with the bot (`npm run levels:calibrate`). Not part of
 * `npm test`: it rewrites `toughness` of every horde and the boss HP in
 * src/data/levels/*.json, keeping everything else as authored.
 *
 * 1. Road: each horde gets HP in proportion to the squad's DPS when it
 *    arrives (bigger hordes take a bit longer), times one factor per level,
 *    searched so a good run kills ghosts ~KILL_TARGET m out on average.
 * 2. Boss: HP = DPS at the arena × seconds, searched so the boss lasts
 *    BOSS_SECONDS with good play and still lands blows.
 * 3. The rules from tests/level/levels.test.ts are checked; failures nudge the
 *    road factor and the level is redone.
 */
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Game } from '../../src/core/Game';
import { GameEvent } from '../../src/core/EventQueue';
import { loadGameData, type EnemyId } from '../../src/data';
import { loadLevels } from '../../src/level';
import type { LevelDef } from '../../src/level/schema';
import { computeDps, enemyHpForLevel } from '../../src/logic/combat';
import { playLevel } from '../helpers/bot';

const KILL_TARGET = 12;
const BOSS_SECONDS: [number, number] = [12, 18];
const data = loadGameData();

type Horde = Extract<LevelDef['segments'][number], { type: 'horde' }>;

interface RoadRun {
  won: boolean;
  /** Squad DPS when each horde was 22 m away (index = horde order). */
  dps: number[];
  meanKill: number;
  arenaSquad: number;
}

function hordes(level: LevelDef): Horde[] {
  return level.segments.filter((s): s is Horde => s.type === 'horde');
}

function withBoss(level: LevelDef, hp: number): LevelDef {
  return { ...level, segments: level.segments.map((s) => (s.type === 'bossArena' ? { ...s, hp } : s)) };
}

function road(level: LevelDef): RoadRun {
  const list = hordes(level);
  const dps = list.map(() => 0);
  let kills = 0;
  let killSum = 0;
  const result = playLevel(withBoss(level, 1), {
    onTick: (game: Game) => {
      const s = game.state;
      list.forEach((h, i) => {
        if (!dps[i] && s.distance >= h.z - 22) dps[i] = computeDps(s.squadCount, game.data.weapons[s.weaponId], s.dmgMult, s.rateMult);
      });
      const ev = game.events;
      for (let e = 0; e < ev.length; e++) {
        if (ev.type[e] !== GameEvent.ZombieKilled) continue;
        kills++;
        killSum += -(ev.z[e] ?? 0);
      }
    },
  });
  return { won: result.won, dps, meanKill: kills ? killSum / kills : 0, arenaSquad: result.arena?.squad ?? 0 };
}

/** Toughness so each horde takes ~k seconds of the squad's fire (more for bigger hordes). */
function shape(level: LevelDef, dps: number[], k: number): LevelDef {
  let i = 0;
  const segments = level.segments.map((s) => {
    if (s.type !== 'horde') return s;
    const d = Math.max(dps[i++] ?? 0, 1);
    const def = data.enemies.types[s.enemy as EnemyId];
    const hp = enemyHpForLevel(def.hp, level.id, data.enemies.hpScalePerLevel) * s.count;
    const seconds = k * Math.pow(s.count / 10, 0.6) * (s.enemy === 'genderuwo' ? 2 : 1);
    return { ...s, toughness: Math.max(0.05, Math.round(((d * seconds) / hp) * 100) / 100) };
  });
  return { ...level, segments };
}

/**
 * A horde can be too big to shoot down whatever its HP (fast swarms vs a few
 * guards): while even paper-thin ghosts overrun a good run, trim the horde
 * that broke through by 20 %.
 */
function fitCounts(level: LevelDef): LevelDef {
  let current = level;
  for (let round = 0; round < 40; round++) {
    const thin: LevelDef = {
      ...current,
      segments: current.segments.map((s) => (s.type === 'horde' ? { ...s, toughness: 0.05 } : s.type === 'bossArena' ? { ...s, hp: 1 } : s)),
    };
    let died = -1;
    const run = playLevel(thin, {
      onTick: (game: Game) => {
        if (died < 0 && game.state.squadCount <= 0) died = game.state.distance;
      },
    });
    if (run.won || died < 0) return current;
    // The biggest horde that arrived in the last few meters broke through.
    // Never below 2 (1 genderuwo): a horde may guard a reward or keep the road from going empty (tests check both).
    const floor = (h: Horde): number => (h.enemy === 'genderuwo' ? 1 : 2);
    const culprit = hordes(current)
      .filter((h) => h.z <= died + 1.5 && h.z >= died - 10 && h.count > floor(h))
      .sort((a, b) => b.count * data.enemies.types[b.enemy].contactDamage - a.count * data.enemies.types[a.enemy].contactDamage)[0];
    if (!culprit) return current;
    const count = Math.max(floor(culprit), Math.floor(culprit.count * 0.8));
    console.info(`level ${level.id}: horde at ${culprit.z} ${culprit.enemy} ${culprit.count} → ${count}`);
    current = {
      ...current,
      segments: current.segments.map((s) => (s === culprit ? { ...s, count } : s)),
    };
  }
  return current;
}

/**
 * Dense waves are limited by how many shots the squad fires, not by ghost HP:
 * while even paper-thin ghosts get closer than the target, thin every horde
 * by 12 %.
 */
function fitDensity(level: LevelDef): LevelDef {
  let current = level;
  for (let round = 0; round < 12; round++) {
    const thin: LevelDef = { ...current, segments: current.segments.map((s) => (s.type === 'horde' ? { ...s, toughness: 0.05 } : s)) };
    const run = road(thin);
    if (run.won && run.meanKill >= KILL_TARGET + 0.5) return current;
    if (process.env.TRACE) {
      const log: string[] = [];
      let last = -1;
      playLevel(thin, {
        onTick: (game: Game) => {
          if (game.state.squadCount !== last) log.push(`${game.state.distance.toFixed(0)}:${(last = game.state.squadCount)}`);
        },
      });
      console.info(`  thin run (won=${run.won}): ${log.join(' ')}`);
    }
    console.info(`level ${level.id}: thin ghosts kill at ${run.meanKill.toFixed(1)} m → thinning hordes`);
    current = {
      ...current,
      segments: current.segments.map((s) => (s.type === 'horde' && s.count > 2 ? { ...s, count: Math.max(2, Math.round(s.count * 0.88)) } : s)),
    };
  }
  return current;
}

interface RoadFit {
  level: LevelDef;
  k: number;
  dps: number[];
}

/**
 * Bisection on the road factor with a fixed DPS profile, then the profile is
 * refreshed from the best winning run and the search repeats around it.
 * Returns a tested, winning road (or the last try if nothing won).
 */
function calibrateRoad(level: LevelDef, k0: number): RoadFit {
  let dps = road(level).dps;
  let k = k0;
  let best: (RoadFit & { err: number }) | null = null;
  for (let outer = 0; outer < 3; outer++) {
    let lo = k / 6;
    let hi = k * 6;
    for (let round = 0; round < 10; round++) {
      const shaped = shape(level, dps, k);
      const run = road(shaped);
      if (process.env.TRACE) console.info(`  road k=${k.toFixed(2)} won=${run.won} kill=${run.meanKill.toFixed(1)} arena=${run.arenaSquad}`);
      if (run.won) {
        const err = Math.abs(run.meanKill - KILL_TARGET);
        if (!best || err < best.err) best = { level: shaped, k, dps: run.dps, err };
        if (err < 0.6) break;
      }
      if (run.won && run.meanKill > KILL_TARGET) lo = k;
      else hi = k;
      k = Math.sqrt(lo * hi);
    }
    if (!best) break;
    dps = best.dps;
    k = best.k;
  }
  return best ?? { level: shape(level, dps, k), k, dps };
}

function calibrateBoss(level: LevelDef): LevelDef | null {
  const arena = playLevel(withBoss(level, 1)).arena;
  if (!arena) {
    console.info('  boss: road lost');
    return null;
  }
  let lo = 2;
  let hi = 60;
  let best: LevelDef | null = null;
  for (let round = 0; round < 16; round++) {
    const seconds = (lo + hi) / 2;
    const hp = Math.round((arena.dps * seconds) / 100) * 100;
    const candidate = withBoss(level, Math.max(100, hp));
    const run = playLevel(candidate);
    if (!run.won) hi = seconds;
    else if (run.bossTime < BOSS_SECONDS[0]) lo = seconds;
    else if (run.bossTime > BOSS_SECONDS[1]) hi = seconds;
    else {
      best = candidate;
      if (run.squad < (run.arena?.squad ?? 0)) break;
      lo = seconds;
    }
  }
  return best;
}

/** The same rules as tests/level/levels.test.ts; returns what failed. */
function verify(level: LevelDef): 'ok' | 'tooHard' | 'tooEasy' {
  const good = playLevel(level);
  if (!good.won || good.time >= 110 || good.bossTime <= 10 || good.squad >= (good.arena?.squad ?? 0)) {
    console.info(`  good run: won=${good.won} time=${good.time.toFixed(0)} boss=${good.bossTime.toFixed(1)}s squad ${good.arena?.squad}→${good.squad}`);
    return 'tooHard';
  }
  if (level.id <= 2) {
    const pairs = level.segments.filter((s) => s.type === 'gatePair').length;
    for (let i = 0; i < pairs; i++) {
      const arena = playLevel(level, { wrongPairs: [i] }).arena?.squad ?? 0;
      if (arena < 3) {
        console.info(`  wrong pair ${i}: reached the boss with ${arena}`);
        return 'tooHard';
      }
    }
  }
  if (playLevel(level, { wrongPairs: [0, 1, 2, 3, 4, 5, 6], skipBarrels: true }).won) return 'tooEasy';
  const staticWins = [-4.2, 0, 4.2].filter((x) => {
    const game = new Game(loadGameData(), 1);
    game.startLevel(level);
    for (let i = 0; i < 60 * 150 && game.phase.state !== 'Win' && game.phase.state !== 'Lose'; i++) {
      game.state.squadTargetX = x;
      game.events.clear();
      game.tick(1 / 60);
    }
    return game.phase.state === 'Win';
  }).length;
  return staticWins > 1 ? 'tooEasy' : 'ok';
}

function write(level: LevelDef): void {
  const lines = level.segments.map((s) => `    ${JSON.stringify(s).replaceAll(',"', ', "').replaceAll('":', '": ')}`);
  const json = [
    '{',
    `  "id": ${level.id},`,
    `  "scrollSpeed": ${level.scrollSpeed},`,
    `  "startSoldiers": ${level.startSoldiers},`,
    '  "segments": [',
    lines.join(',\n'),
    '  ]',
    '}',
    '',
  ].join('\n');
  writeFileSync(new URL(`../../src/data/levels/level_${String(level.id).padStart(2, '0')}.json`, import.meta.url), json);
}

const only = process.env.LEVELS?.split(',').map(Number);

for (const original of loadLevels()) {
  if (only && !only.includes(original.id)) continue;
  it(`calibrates level ${original.id}`, { timeout: 30 * 60_000 }, () => {
    const fitted = fitDensity(fitCounts(original));
    let k = 2;
    let bias = 1;
    let done: LevelDef | null = null;
    for (let attempt = 0; attempt < 14 && !done; attempt++) {
      const roadDone = calibrateRoad(fitted, k);
      k = roadDone.k;
      const tuned = bias === 1 ? roadDone.level : shape(fitted, roadDone.dps, k * bias);
      const withBossHp = calibrateBoss(tuned);
      const verdict = withBossHp ? verify(withBossHp) : 'tooHard';
      console.info(`level ${original.id} attempt ${attempt}: k=${(k * bias).toFixed(2)} → ${verdict}`);
      if (verdict === 'ok' && withBossHp) done = withBossHp;
      else bias *= verdict === 'tooHard' ? 0.85 : 1.15;
    }
    expect(done, `level ${original.id} could not be calibrated`).not.toBeNull();
    if (done) write(done);
  });
}
