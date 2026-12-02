import { describe, expect, it, vi } from 'vitest';
import { GAME_TRANSITIONS, StateMachine, type GamePhase } from '../../src/core/StateMachine';

const create = (initial: GamePhase = 'Menu') => new StateMachine<GamePhase>(initial, GAME_TRANSITIONS);

describe('StateMachine (game phases)', () => {
  it('follows the PRD happy path Menu → Playing → BossFight → Win → Menu', () => {
    const sm = create();
    sm.transition('Playing');
    sm.transition('BossFight');
    sm.transition('Win');
    sm.transition('Menu');
    expect(sm.state).toBe('Menu');
  });

  it('allows losing from Playing and from BossFight', () => {
    const a = create('Playing');
    a.transition('Lose');
    expect(a.state).toBe('Lose');

    const b = create('BossFight');
    b.transition('Lose');
    expect(b.state).toBe('Lose');
  });

  it('allows Retry / Next straight from the result screens', () => {
    expect(create('Lose').can('Playing')).toBe(true);
    expect(create('Win').can('Playing')).toBe(true);
  });

  it('rejects invalid transitions and keeps the current state', () => {
    const sm = create();
    expect(sm.can('Win')).toBe(false);
    expect(() => sm.transition('BossFight')).toThrow(/Menu → BossFight/);
    expect(sm.state).toBe('Menu');
    expect(create('Playing').can('Win')).toBe(false);
  });

  it('notifies listeners with (to, from) and supports unsubscribe', () => {
    const sm = create();
    const listener = vi.fn();
    const off = sm.onChange(listener);
    sm.transition('Playing');
    expect(listener).toHaveBeenCalledWith('Playing', 'Menu');
    off();
    sm.transition('BossFight');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
