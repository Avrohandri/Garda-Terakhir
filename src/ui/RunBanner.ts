import type { Game } from '../core/Game';

/**
 * Temporary "squad wiped out" banner with tap-to-retry. Replaced by the real
 * Lose screen in M5/M6.
 */
export class RunBanner {
  private readonly el: HTMLDivElement;
  private visible = false;

  constructor(uiRoot: HTMLElement, private readonly game: Game) {
    this.el = document.createElement('div');
    this.el.className = 'run-banner';
    this.el.innerHTML = '<strong>Pasukan habis!</strong><span>Ketuk untuk main lagi</span>';
    this.el.hidden = true;
    this.el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.game.restart();
    });
    uiRoot.appendChild(this.el);
  }

  update(): void {
    const show = this.game.phase.state === 'Lose';
    if (show !== this.visible) {
      this.visible = show;
      this.el.hidden = !show;
    }
  }
}
