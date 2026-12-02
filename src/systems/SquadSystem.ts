import type { WorldState } from '../core/Game';
import type { Tuning } from '../data';
import { formationHalfWidth, visibleSoldierCount, type FormationSlot } from '../logic/formation';
import { approach, clamp, squadXLimit } from '../logic/movement';
import type { InputSource } from './InputSystem';

/**
 * Steers the squad: input moves a target X, the squad center eases toward it
 * (lerp 12/s), and both are clamped so the whole formation stays on the road.
 */
export function updateSquad(
  state: WorldState,
  input: InputSource | null,
  tuning: Tuning,
  slots: readonly FormationSlot[],
  dt: number,
): void {
  const maxCount = tuning.squad.maxSoldiers;
  state.squadCount = clamp(Math.floor(state.squadCount), 0, maxCount);

  if (input) {
    state.squadTargetX += input.consumeDragMeters();
    state.squadTargetX += input.keyAxis * tuning.input.keyboardSpeed * dt;
  }

  const visible = visibleSoldierCount(state.squadCount, tuning.squad.maxVisibleSoldiers);
  const limit = squadXLimit(tuning.world.roadWidth, formationHalfWidth(slots, visible));
  state.squadTargetX = clamp(state.squadTargetX, -limit, limit);
  state.squadX = clamp(approach(state.squadX, state.squadTargetX, tuning.input.lerpPerSecond, dt), -limit, limit);
}
