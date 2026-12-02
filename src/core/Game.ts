import type { GameData, Tuning, WeaponId } from '../data';
import { Barrels } from '../entities/Barrels';
import { Bullets } from '../entities/Bullets';
import { Gates } from '../entities/Gates';
import { Zombies } from '../entities/Zombies';
import { createRng } from '../logic/combat';
import { hexFormation, type FormationSlot } from '../logic/formation';
import { updateBarrels } from '../systems/BarrelSystem';
import { resolveSquadContacts, updateEnemies } from '../systems/EnemySystem';
import type { InputSource } from '../systems/InputSystem';
import { ProjectileSystem } from '../systems/ProjectileSystem';
import { updateGates } from '../systems/GateSystem';
import { updateSandbox } from '../systems/SpawnSystem';
import { updateSquad } from '../systems/SquadSystem';
import { Targeting } from '../systems/TargetingSystem';
import { updateWeapons } from '../systems/WeaponSystem';
import { EventQueue } from './EventQueue';
import { SpatialGrid } from './SpatialGrid';
import { GAME_TRANSITIONS, StateMachine, type GamePhase } from './StateMachine';

/** Plain-data simulation state. Rendering reads this; it never writes it. */
export interface WorldState {
  /** Total meters the world has scrolled toward the camera. */
  distance: number;
  /** `distance` at the previous tick, for render interpolation. */
  prevDistance: number;
  /** Squad center X in meters (0 = middle of the road). */
  squadX: number;
  prevSquadX: number;
  /** Where input wants the squad; `squadX` eases toward it. */
  squadTargetX: number;
  /** Logical number of soldiers N (PRD 4.1). */
  squadCount: number;
  /** Highest N reached this level (for stars, PRD 4.6). */
  peakSquad: number;
  weaponId: WeaponId;
  dmgMult: number;
  rateMult: number;
  level: number;
  kills: number;
  coins: number;
  shots: number;
  gatesPassed: number;
  barrelsDestroyed: number;
  /** Elapsed simulation time in seconds. */
  time: number;
  paused: boolean;
}

/** Grid covers the road plus margin, from beyond the spawn point to behind the camera. */
const GRID_MIN_X = -8;
const GRID_MAX_X = 8;
const GRID_MIN_Z = -100;
const GRID_MAX_Z = 16;

export class Game {
  readonly state: WorldState;
  readonly phase = new StateMachine<GamePhase>('Menu', GAME_TRANSITIONS);
  /** Hex slots for every soldier that can be drawn (index i = i-th soldier). */
  readonly formation: readonly FormationSlot[];
  readonly zombies: Zombies;
  readonly bullets: Bullets;
  readonly gates: Gates;
  readonly barrels: Barrels;
  readonly grid: SpatialGrid;
  readonly targeting: Targeting;
  readonly events = new EventQueue(1024);
  /** Per visible soldier: seconds until the next shot. */
  readonly cooldowns: Float32Array;
  rng: () => number;
  sandboxTimer = 1.5;
  input: InputSource | null = null;

  private readonly projectiles: ProjectileSystem;

  constructor(
    readonly data: GameData,
    private readonly seed = 1,
  ) {
    const t = data.tuning;
    this.rng = createRng(seed);
    this.formation = hexFormation(t.squad.maxVisibleSoldiers, t.squad.spacing);
    this.zombies = new Zombies(t.combat.maxZombies);
    this.bullets = new Bullets(t.combat.maxBullets);
    this.gates = new Gates(t.gates.capacity);
    this.barrels = new Barrels(data.barrels.capacity);
    this.grid = new SpatialGrid(GRID_MIN_X, GRID_MAX_X, GRID_MIN_Z, GRID_MAX_Z, t.combat.gridCell, t.combat.maxZombies);
    this.targeting = new Targeting(this.grid, this.zombies, this.barrels);
    this.projectiles = new ProjectileSystem(this);
    this.cooldowns = new Float32Array(t.squad.maxVisibleSoldiers);
    this.state = this.initialState();
    this.staggerCooldowns();
  }

  get tuning(): Tuning {
    return this.data.tuning;
  }

  /** Resets the run and starts playing again (temporary Retry until M5/M6 screens). */
  restart(): void {
    this.rng = createRng(this.seed);
    Object.assign(this.state, this.initialState());
    this.zombies.reset();
    this.bullets.reset();
    this.gates.reset();
    this.barrels.reset();
    this.events.clear();
    this.sandboxTimer = 1.5;
    this.staggerCooldowns();
    if (this.phase.state !== 'Playing' && this.phase.can('Playing')) this.phase.transition('Playing');
  }

  /**
   * Advances the simulation by one fixed step, in the PRD system order:
   * Input → Squad → LevelRunner → Targeting → Weapon → Projectile → Enemy →
   * Gate → Barrel → Collision → Effects → UI.
   */
  tick(dt: number): void {
    const s = this.state;
    s.prevDistance = s.distance;
    s.prevSquadX = s.squadX;
    if (s.paused) return;
    if (this.phase.state !== 'Playing' && this.phase.state !== 'BossFight') return;

    s.time += dt;
    updateSquad(s, this.input, this.tuning, this.formation, dt); // Input + Squad
    updateSandbox(this, dt); // LevelRunner stand-in (M5)
    const z = this.zombies;
    this.grid.rebuild(z.highWater, z.x, z.z, (i) => z.alive[i] === 1);
    updateWeapons(this, dt); // Targeting + Weapon
    this.projectiles.update(dt);
    updateEnemies(this, dt);
    updateGates(this, dt);
    updateBarrels(this, dt);
    resolveSquadContacts(this); // Collision
    if (s.squadCount > s.peakSquad) s.peakSquad = s.squadCount;

    s.distance += this.tuning.world.scrollSpeed * dt;

    if (s.squadCount <= 0 && this.phase.can('Lose')) this.phase.transition('Lose');
  }

  private initialState(): WorldState {
    const start = this.data.tuning.squad.startSoldiers;
    return {
      distance: 0,
      prevDistance: 0,
      squadX: 0,
      prevSquadX: 0,
      squadTargetX: 0,
      squadCount: start,
      peakSquad: start,
      weaponId: 'pistol',
      dmgMult: 1,
      rateMult: 1,
      level: 1,
      kills: 0,
      coins: 0,
      shots: 0,
      gatesPassed: 0,
      barrelsDestroyed: 0,
      time: 0,
      paused: false,
    };
  }

  private staggerCooldowns(): void {
    for (let i = 0; i < this.cooldowns.length; i++) this.cooldowns[i] = this.rng() * 0.5;
  }
}
