import type { Game } from '../core/Game';
import { button, el, formatCoins, setText } from './dom';

/** Pause, level number, progress to the boss and coins (PRD 6: minimal HUD). */
export class Hud {
  readonly root = el('div', 'hud');
  private readonly level = el('b');
  private readonly fill = el('i');
  private readonly coins = el('span', 'coin-chip');
  private shownCoins = 0;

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
    // Each new whole coin makes the chip hop (restart the CSS animation).
    const whole = Math.floor(state.coins);
    if (whole > this.shownCoins) {
      this.coins.classList.remove('bump');
      void this.coins.offsetWidth;
      this.coins.classList.add('bump');
    }
    this.shownCoins = whole;
    this.fill.style.transform = `scaleX(${this.game.progress.toFixed(3)})`;
  }
}
