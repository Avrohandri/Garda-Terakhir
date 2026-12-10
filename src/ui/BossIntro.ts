import type { BossVariant } from '../data';
import type { Boss } from '../entities/Boss';
import { getPortraits } from '../render/portraits';
import { el, setText } from './dom';

/** How long the banner stays up (s). */
const SHOW_TIME = 2.6;
const SWEEP: Keyframe[] = [
  { transform: 'translateX(-115%) skewY(-6deg)', opacity: 0 },
  { transform: 'translateX(4%) skewY(-6deg)', opacity: 1, offset: 0.12 },
  { transform: 'translateX(0) skewY(-6deg)', opacity: 1, offset: 0.2 },
  { transform: 'translateX(0) skewY(-6deg)', opacity: 1, offset: 0.85 },
  { transform: 'translateX(115%) skewY(-6deg)', opacity: 0 },
];

/**
 * "Boss appears!" banner: a red tape sweeping across the screen with the
 * giant's portrait and name when the boss fight starts.
 */
export class BossIntro {
  private readonly root = el('div', 'boss-intro');
  private readonly img = el('img');
  private readonly title = el('small');
  private readonly name = el('b');
  private readonly blow = el('span');
  private wasActive = false;
  private timer = 0;

  constructor(uiRoot: HTMLElement) {
    this.root.hidden = true;
    this.img.alt = '';
    const text = el('div');
    text.append(this.title, this.name, this.blow);
    const tape = el('div', 'boss-intro-tape');
    tape.append(this.img, text);
    this.root.append(tape);
    uiRoot.append(this.root);
  }

  update(boss: Boss, variant: BossVariant | undefined, level: number, dt: number): void {
    if (boss.active && !this.wasActive && variant) this.show(variant, level);
    this.wasActive = boss.active;
    if (this.timer > 0) {
      this.timer -= dt;
      if (this.timer <= 0 || !boss.active) {
        this.timer = 0;
        this.root.hidden = true;
      }
    }
  }

  private show(variant: BossVariant, level: number): void {
    this.img.src = getPortraits()[variant.id];
    setText(this.title, `Boss wilayah ${level} muncul!`);
    setText(this.name, variant.name);
    setText(this.blow, `Tiap pukulan −${variant.hitDamage} penjaga`);
    this.root.hidden = false;
    this.timer = SHOW_TIME;
    const tape = this.root.firstElementChild;
    if (tape instanceof HTMLElement && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      tape.animate(SWEEP, { duration: SHOW_TIME * 1000, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)', fill: 'both' });
    }
  }
}
