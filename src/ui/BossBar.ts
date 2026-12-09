import type { Boss } from '../entities/Boss';

/** Name and HP bar floating above the boss. */
export class BossBar {
  private readonly el = document.createElement('div');
  private readonly fill = document.createElement('i');
  private readonly name = document.createElement('b');

  constructor(uiRoot: HTMLElement) {
    this.el.className = 'boss-bar';
    this.el.hidden = true;
    const track = document.createElement('div');
    track.append(this.fill);
    this.el.append(this.name, track);
    uiRoot.append(this.el);
  }

  /** `x`, `y` in CSS pixels relative to the game view. */
  update(boss: Boss, name: string, x: number, y: number): void {
    this.el.hidden = !boss.active;
    if (!boss.active) return;
    if (this.name.textContent !== name) this.name.textContent = name;
    this.el.classList.toggle('enraged', boss.enraged);
    this.fill.style.transform = `scaleX(${Math.max(0, boss.hp / boss.maxHp).toFixed(3)})`;
    // Stays below the HUD even when the boss is at the top of the screen.
    this.el.style.transform = `translate(${x.toFixed(1)}px, ${Math.max(112, y).toFixed(1)}px) translate(-50%, -100%)`;
  }
}
