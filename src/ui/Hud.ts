import type { Game } from '../core/Game';
import { button, el, formatCoins, setText } from './dom';

/** Pause, level number, progress to the boss and coins (PRD 6: minimal HUD). */
export class Hud {
  readonly root = el('div', 'hud');
  private readonly level = el('b');
  private readonly fill = el('i');
  private readonly coins = el('span', 'coin-chip');

  constructor(
    uiRoot: HTMLElement,
    private readonly game: Game,
    pause: () => void,
  ) {
    const pauseButton = button('', pause, 'btn-pause');
    pauseButton.setAttribute('aria-label', 'Jeda');
    const track = el('div', 'progress');
    track.append(this.fill);
    this.root.append(pauseButton, this.level, track, this.coins);
    uiRoot.append(this.root);
  }

  update(): void {
    const { phase, state } = this.game;
    this.root.hidden = phase.state === 'Menu';
    setText(this.level, `Level ${state.level}`);
    setText(this.coins, formatCoins(state.coins));
    this.fill.style.transform = `scaleX(${this.game.progress.toFixed(3)})`;
  }
}
