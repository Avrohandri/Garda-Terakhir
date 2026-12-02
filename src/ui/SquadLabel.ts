import { approach } from '../logic/movement';

/**
 * The squad size N floating above the squad (PRD 4.1 / 6). The shown number
 * counts toward the real value and "punches" (scales up) whenever N changes.
 */
export class SquadLabel {
  private readonly el: HTMLDivElement;
  private shown = -1;
  private lastTarget = -1;
  private punch = 0;

  constructor(uiRoot: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'squad-count';
    uiRoot.appendChild(this.el);
  }

  /** `x`, `y` in CSS pixels relative to the game view; `dt` = real frame time. */
  update(x: number, y: number, count: number, dt: number): void {
    if (this.shown < 0) this.shown = count;
    if (count !== this.lastTarget) {
      if (this.lastTarget >= 0) this.punch = 1;
      this.lastTarget = count;
    }
    this.shown = approach(this.shown, count, 14, dt);
    if (Math.abs(this.shown - count) < 0.5) this.shown = count;
    this.punch *= Math.exp(-9 * dt);

    const text = String(Math.round(this.shown));
    if (this.el.textContent !== text) this.el.textContent = text;
    const scale = 1 + 0.45 * this.punch;
    this.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
  }
}
