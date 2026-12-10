import { Game } from '../../src/core/Game';
import { loadGameData } from '../../src/data';
import type { Gate } from '../../src/entities/Gates';
import { ENEMY_KINDS } from '../../src/entities/Zombies';
import type { LevelDef } from '../../src/level/schema';
import { computeDps } from '../../src/logic/combat';
import { formationHalfWidth, visibleSoldierCount } from '../../src/logic/formation';
import { applySquadGate } from '../../src/logic/gateMath';
import type { InputSource } from '../../src/systems/InputSystem';

const STEP = 1 / 60;

export interface BotOptions {
  /** Gate pairs (0-based order) where the bot deliberately takes the worse side. */
  wrongPairs?: readonly number[];
  /** Ignore (dodge) every barrel reward. */
  skipBarrels?: boolean;
  seed?: number;
  onTick?: (game: Game) => void;
}

/** Plays through the normal input path: limited speed, no peeking past what is on screen. */
class Bot implements InputSource {
  readonly keyAxis = 0;
  private pairsSeen = new Map<number, number>();

  constructor(
    private readonly game: Game,
    private readonly opt: BotOptions,
  ) {}

  consumeDragMeters(): number {
    const want = this.desiredX() - this.game.state.squadTargetX;
    const max = 7 * STEP;
    return Math.max(-max, Math.min(max, want));
  }

  private desiredX(): number {
    const g = this.game;
    const s = g.state;
    const half = formationHalfWidth(g.formation, visibleSoldierCount(s.squadCount, 60));

    // 1. About to hit an unbroken barrel: step aside.
    for (const b of g.barrels.list) {
      if (!b.active || b.z < -7 || b.z > 1.5) continue;
      const clear = half + b.radius + 0.4;
      if (Math.abs(s.squadX - b.x) >= clear) continue;
      // Prefer the side toward the middle, unless another barrel in the same row blocks it.
      const sides = b.x > 0 ? [b.x - clear, b.x + clear] : [b.x + clear, b.x - clear];
      const free = sides.find(
        (x) =>
          Math.abs(x) <= g.tuning.world.roadWidth / 2 - half &&
          !g.barrels.list.some((o) => o !== b && o.active && Math.abs(o.z - b.z) < 3 && Math.abs(x - o.x) < half + o.radius + 0.4),
      );
      return free ?? sides[0] ?? 0;
    }
    // 1b. A charging ghost (one that never steers, e.g. babi ngepet) is about to ram the squad: step aside.
    for (let i = 0; i < g.zombies.highWater; i++) {
      if (g.zombies.alive[i] !== 1) continue;
      const def = g.data.enemies.types[ENEMY_KINDS[g.zombies.kind[i] ?? 0] ?? 'pocong'];
      const z = g.zombies.z[i] ?? 0;
      if (def.seekSpeed > 0 || z < -9 || z > 0) continue;
      const x = g.zombies.x[i] ?? 0;
      const clear = half + def.radius + 0.5;
      if (Math.abs(s.squadX - x) < clear) return x > 0 ? x - clear : x + clear;
    }
    // 2. A gate is close: commit to a side.
    let gate: Gate | undefined;
    for (const c of g.gates.list) if (c.active && c.z > -14 && c.z < 0 && (!gate || c.z > gate.z)) gate = c;
    if (gate) return this.gateX(gate);
    // 3. Shoot a reward that can be broken in time.
    const dps = computeDps(s.squadCount, g.data.weapons[s.weaponId], s.dmgMult, s.rateMult);
    if (!this.opt.skipBarrels) {
      for (const b of g.barrels.list) {
        if (b.active && b.rewards.length && b.z > -30 && b.z < -5 && b.hp < dps * 4) return b.x;
      }
    }
    // 4. Otherwise face the nearest zombies.
    let x = s.squadX;
    let near = -40;
    for (let i = 0; i < g.zombies.highWater; i++) {
      const z = g.zombies.z[i] ?? 0;
      if (g.zombies.alive[i] === 1 && z > near && z < -1) {
        near = z;
        x = g.zombies.x[i] ?? 0;
      }
    }
    return x;
  }

  private gateX(gate: Gate): number {
    const score = (c: Gate): number => {
      if (c.kind === 'power') return this.game.state.squadCount * (c.op === 'dmg' ? 1 + c.value / 100 : c.value);
      return applySquadGate(this.game.state.squadCount, c.op, c.value, 200);
    };
    const partner = this.game.gates.list[gate.partner];
    if (!partner) return (gate.x0 + gate.x1) / 2 > 0 ? -2.5 : 2.5; // single gates in levels are harmful
    const id = Math.round(this.game.state.distance - gate.z); // authored z identifies the pair
    if (!this.pairsSeen.has(id)) this.pairsSeen.set(id, this.pairsSeen.size);
    const wrong = this.opt.wrongPairs?.includes(this.pairsSeen.get(id) ?? -1);
    const best = score(gate) >= score(partner) === !wrong ? gate : partner;
    return best.x0 < 0 ? -1.8 : 1.8;
  }
}

export function playLevel(level: LevelDef, opt: BotOptions = {}) {
  const game = new Game(loadGameData(), opt.seed ?? 5);
  game.startLevel(level);
  game.input = new Bot(game, opt);
  let arena: { time: number; squad: number; dps: number } | null = null;
  for (let i = 0; i < 60 * 240; i++) {
    game.tick(STEP);
    opt.onTick?.(game); // sees this tick's events
    game.events.clear();
    const s = game.state;
    if (!arena && game.phase.state === 'BossFight') {
      arena = {
        time: s.time,
        squad: s.squadCount,
        dps: computeDps(s.squadCount, game.data.weapons[s.weaponId], s.dmgMult, s.rateMult),
      };
    }
    if (game.phase.state === 'Win' || game.phase.state === 'Lose') break;
  }
  const s = game.state;
  return {
    won: game.phase.state === 'Win',
    phase: game.phase.state,
    progress: game.progress,
    time: s.time,
    bossTime: arena ? s.time - arena.time : 0,
    arena,
    squad: s.squadCount,
    stars: s.stars,
    weapon: s.weaponId,
  };
}
