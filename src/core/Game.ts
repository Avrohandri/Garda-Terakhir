import type { Tuning } from '../data';
import { hexFormation, type FormationSlot } from '../logic/formation';
import type { InputSource } from '../systems/InputSystem';
import { updateSquad } from '../systems/SquadSystem';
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
  /** Elapsed simulation time in seconds. */
  time: number;
  paused: boolean;
}

export class Game {
  readonly state: WorldState;
  readonly phase = new StateMachine<GamePhase>('Menu', GAME_TRANSITIONS);
  /** Hex slots for every soldier that can be drawn (index i = i-th soldier). */
  readonly formation: readonly FormationSlot[];
  input: InputSource | null = null;

  constructor(readonly tuning: Tuning) {
    this.formation = hexFormation(tuning.squad.maxVisibleSoldiers, tuning.squad.spacing);
    this.state = {
      distance: 0,
      prevDistance: 0,
      squadX: 0,
      prevSquadX: 0,
      squadTargetX: 0,
      squadCount: tuning.squad.startSoldiers,
      time: 0,
      paused: false,
    };
  }

  /**
   * Advances the simulation by one fixed step.
   * System order (filled in by later milestones): Input → Squad → LevelRunner →
   * Targeting → Weapon → Projectile → Enemy → Gate → Barrel → Collision → Effects → UI.
   */
  tick(dt: number): void {
    const s = this.state;
    s.prevDistance = s.distance;
    s.prevSquadX = s.squadX;
    if (s.paused) return;
    if (this.phase.state !== 'Playing') return;

    s.time += dt;
    updateSquad(s, this.input, this.tuning, this.formation, dt);
    s.distance += this.tuning.world.scrollSpeed * dt;
  }
}
