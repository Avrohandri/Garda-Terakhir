import type { Game } from '../core/Game';
import { spawnBarrel } from '../systems/BarrelSystem';
import { spawnBoss } from '../systems/BossSystem';
import { spawnGatePair, spawnSingleGate } from '../systems/GateSystem';
import { spawnHorde } from '../systems/SpawnSystem';
import type { LevelDef, Segment } from './schema';

/**
 * Spawns level segments as they come within `spawnAhead` meters. Zombies walk
 * on top of the scroll, so they spawn later than static objects and still
 * reach the squad exactly at their authored `z`.
 */
export class LevelRunner {
  private next = 0;
  private readonly queue: { at: number; segment: Segment }[];
  /** Distance at which the road stops and the boss appears. */
  readonly arenaZ: number;

  constructor(
    readonly level: LevelDef,
    private readonly game: Game,
  ) {
    const ahead = game.tuning.world.spawnAhead;
    this.queue = level.segments
      .map((segment) => ({
        segment,
        at: segment.type === 'bossArena' ? segment.z : segment.z - ahead / this.approachFactor(segment),
      }))
      .sort((a, b) => a.at - b.at);
    this.arenaZ = level.segments.at(-1)?.z ?? 0;
  }

  reset(): void {
    this.next = 0;
  }

  update(): void {
    const d = this.game.state.distance;
    for (let e = this.queue[this.next]; e && e.at <= d; e = this.queue[this.next]) {
      this.next++;
      this.spawn(e.segment, -(e.segment.z - d) * this.approachFactor(e.segment));
    }
  }

  /** How much faster than the road this segment approaches (1 for static objects). */
  private approachFactor(s: Segment): number {
    if (s.type !== 'horde') return 1;
    return 1 + this.game.data.enemies.types[s.enemy].speed / this.level.scrollSpeed;
  }

  private spawn(s: Segment, z: number): void {
    const game = this.game;
    const x = 'lane' in s ? (game.tuning.world.lanes[s.lane + 1] ?? 0) : 0;
    switch (s.type) {
      case 'gatePair':
        spawnGatePair(game, z, s.left, s.right);
        break;
      case 'singleGate':
        spawnSingleGate(game, z, x, s.gate);
        break;
      case 'horde':
        spawnHorde(game, s.enemy, s.count, x, z, s.perRow, s.enemy === 'genderuwo' ? 1.6 : 0.95, 0.25, s.toughness);
        break;
      case 'barrel':
        spawnBarrel(game, x, z, { kind: 'barrel', hp: s.hp, rewards: [s.reward] });
        break;
      case 'rewardStack':
        spawnBarrel(game, x, z, { kind: 'stack', hp: s.hp, rewards: s.rewards });
        break;
      case 'obstacle':
        spawnBarrel(game, x, z, { kind: 'barricade', hp: s.hp, rewards: [] });
        break;
      case 'bossArena':
        spawnBoss(game, s.hp, s.enrage);
        break;
    }
  }
}
