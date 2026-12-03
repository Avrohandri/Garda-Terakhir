import type { Game } from '../core/Game';

/** Level number, progress to the boss and coins (PRD 6: minimal HUD). */
export class Hud {
  private readonly level = document.createElement('b');
  private readonly fill = document.createElement('i');
  private readonly coins = document.createElement('span');

  constructor(uiRoot: HTMLElement, private readonly game: Game) {
    const el = document.createElement('div');
    el.className = 'hud';
    const track = document.createElement('div');
    track.append(this.fill);
    el.append(this.level, track, this.coins);
    uiRoot.append(el);
  }

  update(): void {
    const { level, coins } = this.game.state;
    setText(this.level, `Level ${level}`);
    setText(this.coins, String(coins));
    this.fill.style.transform = `scaleX(${this.game.progress.toFixed(3)})`;
  }
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
