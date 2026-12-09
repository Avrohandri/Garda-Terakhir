import type { SaveData } from '../save/SaveData';
import { button, el, formatCoins, screen, setText } from './dom';

export interface MenuActions {
  play(level: number): void;
  openUpgrades(): void;
  openSettings(): void;
}

/** Title, level picker, Play, coins, Upgrade and Settings (PRD 6: main menu). */
export class MainMenu {
  readonly root: HTMLDivElement;
  private readonly coins = el('span', 'coin-chip');
  private readonly levelLabel = el('b');
  private readonly stars = el('span', 'menu-stars');
  private readonly prev: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private selected = 1;

  constructor(
    uiRoot: HTMLElement,
    private readonly save: SaveData,
    actions: MenuActions,
  ) {
    this.root = screen(uiRoot, 'menu');
    this.selected = save.unlocked;
    this.prev = button('‹', () => this.pick(-1), 'btn-icon');
    this.prev.setAttribute('aria-label', 'Level sebelumnya');
    this.next = button('›', () => this.pick(1), 'btn-icon');
    this.next.setAttribute('aria-label', 'Level berikutnya');

    const title = el('h1', 'menu-title', 'Garda Terakhir');
    const tagline = el('p', 'menu-tagline', 'Jaga jalan layang terakhir dari gerombolan rawa.');
    const picker = el('div', 'level-picker');
    const label = el('div');
    label.append(this.levelLabel, this.stars);
    picker.append(this.prev, label, this.next);
    const play = button('Main', () => actions.play(this.selected), 'btn btn-primary btn-big');
    const row = el('div', 'menu-row');
    row.append(button('Upgrade', () => actions.openUpgrades()), button('Pengaturan', () => actions.openSettings()));
    const top = el('div', 'menu-top');
    top.append(this.coins);
    this.root.append(top, title, tagline, picker, play, row);
  }

  /** Called when the menu opens: jump to the newest unlocked level. */
  reset(): void {
    this.selected = this.save.unlocked;
  }

  update(): void {
    this.selected = Math.min(this.selected, this.save.unlocked);
    setText(this.coins, formatCoins(this.save.coins));
    setText(this.levelLabel, `Level ${this.selected}`);
    const best = this.save.stars[String(this.selected)] ?? 0;
    setText(this.stars, best ? '★'.repeat(best) + '☆'.repeat(3 - best) : 'belum selesai');
    this.prev.disabled = this.selected <= 1;
    this.next.disabled = this.selected >= this.save.unlocked;
  }

  private pick(delta: number): void {
    this.selected = Math.max(1, Math.min(this.save.unlocked, this.selected + delta));
  }
}
