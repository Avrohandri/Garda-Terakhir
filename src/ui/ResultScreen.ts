import type { Game } from '../core/Game';

/** Seconds between the end of the run and the screen, so the last blow is visible. */
const DELAY = 1;

/** Win (stars, coins, next level) and lose (progress, retry) screens. */
export class ResultScreen {
  private readonly el = document.createElement('div');
  private readonly title = document.createElement('strong');
  private readonly stars = document.createElement('div');
  private readonly detail = document.createElement('p');
  private readonly button = document.createElement('button');
  private elapsed = 0;

  constructor(
    uiRoot: HTMLElement,
    private readonly game: Game,
    private readonly levelCount: number,
    next: () => void,
  ) {
    this.el.className = 'result';
    this.el.hidden = true;
    this.stars.className = 'result-stars';
    this.stars.setAttribute('role', 'img');
    for (let i = 0; i < 3; i++) this.stars.append(document.createElement('i'));
    this.button.type = 'button';
    this.button.addEventListener('click', () => {
      if (game.phase.state === 'Win') next();
      else game.restart();
    });
    // Dragging on the screen must not steer the squad underneath.
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.append(this.title, this.stars, this.detail, this.button);
    uiRoot.append(this.el);
  }

  update(dt: number): void {
    const phase = this.game.phase.state;
    if (phase !== 'Win' && phase !== 'Lose') {
      this.elapsed = 0;
      this.el.hidden = true;
      return;
    }
    this.elapsed += dt;
    if (!this.el.hidden || this.elapsed < DELAY) return;
    this.show(phase === 'Win');
  }

  private show(won: boolean): void {
    const s = this.game.state;
    const last = s.level >= this.levelCount;
    this.title.textContent = won ? `Level ${s.level} selesai!` : 'Pasukan habis!';
    this.stars.hidden = !won;
    this.stars.setAttribute('aria-label', `${s.stars} dari 3 bintang`);
    [...this.stars.children].forEach((star, i) => star.classList.toggle('on', i < s.stars));
    const bossUp = this.game.boss.active;
    const reached = bossUp
      ? `Sisa HP boss ${Math.ceil((this.game.boss.hp / this.game.boss.maxHp) * 100)}%`
      : `${Math.floor(this.game.progress * 100)}% perjalanan ke boss`;
    this.detail.textContent = won ? `+${s.coins} koin · sisa ${s.squadCount} penjaga` : reached;
    this.button.textContent = !won ? 'Coba lagi' : last ? 'Main lagi dari level 1' : 'Level berikutnya';
    this.el.hidden = false;
    this.button.focus({ preventScroll: true });
  }
}
