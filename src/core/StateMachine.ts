export type GamePhase = 'Menu' | 'Playing' | 'BossFight' | 'Win' | 'Lose';

/**
 * Allowed game phase transitions (PRD section 7):
 * Menu → Playing → BossFight → Win | Lose → Menu.
 * Playing/BossFight may also quit to Menu (pause → quit), and Win/Lose may go
 * straight back to Playing for the Next / Retry buttons.
 */
export const GAME_TRANSITIONS: Readonly<Record<GamePhase, readonly GamePhase[]>> = {
  Menu: ['Playing'],
  Playing: ['BossFight', 'Lose', 'Menu'],
  BossFight: ['Win', 'Lose', 'Menu'],
  Win: ['Menu', 'Playing'],
  Lose: ['Menu', 'Playing'],
};

export type TransitionListener<S extends string> = (to: S, from: S) => void;

export class StateMachine<S extends string> {
  private current: S;
  private readonly listeners = new Set<TransitionListener<S>>();

  constructor(
    initial: S,
    private readonly transitions: Readonly<Record<S, readonly S[]>>,
  ) {
    this.current = initial;
  }

  get state(): S {
    return this.current;
  }

  can(to: S): boolean {
    return this.transitions[this.current].includes(to);
  }

  /** Moves to `to`, or throws if the transition is not allowed. */
  transition(to: S): void {
    if (!this.can(to)) {
      throw new Error(`Invalid transition ${this.current} → ${to}`);
    }
    const from = this.current;
    this.current = to;
    for (const listener of this.listeners) listener(to, from);
  }

  /** Subscribes to transitions; returns an unsubscribe function. */
  onChange(listener: TransitionListener<S>): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
