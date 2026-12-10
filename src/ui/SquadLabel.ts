import { approach } from '../logic/movement';
import { el } from './dom';
import { icon } from './icons';

/** Changes this close together add up into one "+N" / "−N" pop. */
const DELTA_MERGE = 0.6;
const DELTA_POP: Keyframe[] = [
  { opacity: 0, transform: 'translate(-4px, 6px) scale(0.4)' },
  { opacity: 1, transform: 'translate(0, -4px) scale(1.25)', offset: 0.18 },
  { opacity: 1, transform: 'translate(2px, -10px) scale(1)', offset: 0.6 },
  { opacity: 0, transform: 'translate(4px, -26px) scale(0.9)' },
];
const DELTA_TIMING: KeyframeAnimationOptions = { duration: 900, easing: 'ease-out', fill: 'forwards' };
const SHAKE: Keyframe[] = [
  { translate: '0 0' },
  { translate: '-3px 0' },
  { translate: '3px 0' },
  { translate: '-2px 0' },
  { translate: '0 0' },
];
const SHAKE_TIMING: KeyframeAnimationOptions = { duration: 220 };

/**
 * The squad size N floating above the squad (PRD 4.1 / 6): a guard-head badge
 * with the count, pointing down at the squad. The shown number counts toward
 * the real value and punches on change; gains flash green with a "+N" pop,
 * losses flash red, shake, and pop "−N".
 */
export class SquadLabel {
  private readonly el: HTMLDivElement;
  private readonly num = el('b', 'squad-num');
  private readonly delta = el('span', 'squad-delta');
  private shown = -1;
  private lastTarget = -1;
  private punch = 0;
  private deltaSum = 0;
  private deltaAge = DELTA_MERGE;
  private trendTime = 0;

  constructor(uiRoot: HTMLElement) {
    this.el = el('div', 'squad-count');
    this.el.append(icon('guard', 'squad-icon'), this.num, this.delta);
    uiRoot.appendChild(this.el);
  }

  /** `x`, `y` in CSS pixels relative to the game view; `dt` = real frame time. */
  update(x: number, y: number, count: number, dt: number): void {
    if (this.shown < 0) this.shown = count;
    this.deltaAge += dt;
    if (count !== this.lastTarget) {
      if (this.lastTarget >= 0) this.onChange(count - this.lastTarget);
      this.lastTarget = count;
    }
    this.shown = approach(this.shown, count, 14, dt);
    if (Math.abs(this.shown - count) < 0.5) this.shown = count;
    this.punch *= Math.exp(-9 * dt);
    if (this.trendTime > 0) {
      this.trendTime -= dt;
      if (this.trendTime <= 0) delete this.el.dataset.trend;
    }

    const text = String(Math.round(this.shown));
    if (this.num.textContent !== text) this.num.textContent = text;
    const scale = 1 + 0.4 * this.punch;
    this.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(3)})`;
  }

  private onChange(change: number): void {
    this.punch = 1;
    const up = change > 0;
    const sameWay = this.deltaSum !== 0 && this.deltaSum > 0 === up;
    this.deltaSum = sameWay && this.deltaAge < DELTA_MERGE ? this.deltaSum + change : change;
    this.deltaAge = 0;
    this.delta.textContent = `${this.deltaSum > 0 ? '+' : '−'}${Math.abs(this.deltaSum)}`;
    this.delta.className = `squad-delta ${up ? 'up' : 'down'}`;
    this.delta.animate(DELTA_POP, DELTA_TIMING);
    this.el.dataset.trend = up ? 'up' : 'down';
    this.trendTime = 0.45;
    if (!up) this.el.animate(SHAKE, SHAKE_TIMING);
  }
}
