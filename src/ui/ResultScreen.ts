import type { Game } from '../core/Game';
import { button, el, formatCoins, screen } from './dom';
import { icon, type IconId } from './icons';

/** Seconds between the end of the run and the screen, so the last blow is visible. */
const DELAY = 1;

export interface ResultActions {
  next(): void;
  retry(): void;
  menu(): void;
  /** Coins in the bank after this run was saved. */
  totalCoins(): number;
}

/** Win (stars, coins, next level) and lose (progress, retry) screens (PRD 6). */
export class ResultScreen {
  readonly root: HTMLDivElement;
  private readonly title = el('strong');
  private readonly stars = el('div', 'result-stars');
  private readonly detail = el('p');
  private readonly statRow = el('div', 'result-stats');
  private readonly total = el('p', 'result-total');
  private readonly primary: HTMLButtonElement;
  private elapsed = 0;

  constructor(
    uiRoot: HTMLElement,
    private readonly game: Game,
    private readonly levelCount: number,
    private readonly actions: ResultActions,
  ) {
    this.root = screen(uiRoot, 'result');
    this.stars.setAttribute('role', 'img');
    for (let i = 0; i < 3; i++) this.stars.append(el('i'));
    this.primary = button('', () => this.onPrimary(), 'btn btn-primary btn-big');
    this.root.append(this.title, this.stars, this.detail, this.statRow, this.total, this.primary, button('Menu', () => actions.menu()));
  }

  update(dt: number): void {
    const phase = this.game.phase.state;
    if (phase !== 'Win' && phase !== 'Lose') {
      this.elapsed = 0;
      this.root.hidden = true;
      return;
    }
    this.elapsed += dt;
    if (!this.root.hidden || this.elapsed < DELAY) return;
    this.show(phase === 'Win');
  }

  private get hasNext(): boolean {
    return this.game.state.level < this.levelCount;
  }

  private onPrimary(): void {
    if (this.game.phase.state === 'Lose') this.actions.retry();
    else if (this.hasNext) this.actions.next();
    else this.actions.menu();
  }

  private show(won: boolean): void {
    const s = this.game.state;
    const boss = this.game.boss;
    this.title.textContent = won ? `Level ${s.level} selesai!` : 'Pasukan habis!';
    this.stars.hidden = !won;
    this.stars.setAttribute('aria-label', `${s.stars} dari 3 bintang`);
    [...this.stars.children].forEach((star, i) => star.classList.toggle('on', i < s.stars));
    const reached = boss.active
      ? `Sisa HP boss ${Math.ceil((boss.hp / boss.maxHp) * 100)}%`
      : `${Math.floor(this.game.progress * 100)}% perjalanan ke boss`;
    this.detail.textContent = won ? `Sisa ${s.squadCount} penjaga` : reached;
    this.statRow.replaceChildren(
      stat('skull', s.kills, 'hantu dibasmi'),
      won ? stat('guard', s.squadCount, 'penjaga selamat') : stat('guard', s.peakSquad, 'pasukan terbanyak'),
    );
    this.total.textContent = `+${formatCoins(s.coins)} koin · total ${formatCoins(this.actions.totalCoins())}`;
    this.primary.textContent = !won ? 'Coba lagi' : this.hasNext ? 'Level berikutnya' : 'Tamat! Kembali ke menu';
    this.root.hidden = false;
    this.primary.focus({ preventScroll: true });
  }
}

/** One sticker tile on the result screen: icon, big number, small caption. */
function stat(id: IconId, value: number, caption: string): HTMLDivElement {
  const tile = el('div', 'result-stat');
  tile.append(icon(id, 'stat-icon'), el('b', '', String(value)), el('small', '', caption));
  return tile;
}
