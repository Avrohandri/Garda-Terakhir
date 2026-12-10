import { UPGRADE_IDS, runBonus, upgradeCost, type MetaConfig, type UpgradeId } from '../logic/upgrades';
import type { SaveData } from '../save/SaveData';
import { button, el, formatCoins, iconButton, screen, setText } from './dom';

interface Card {
  level: HTMLElement;
  effect: HTMLElement;
  buy: HTMLButtonElement;
}

/** Three upgrade cards with level and price (PRD 6: Upgrade screen). */
export class UpgradeScreen {
  readonly root: HTMLDivElement;
  private readonly coins = el('span', 'coin-chip');
  private readonly cards = new Map<UpgradeId, Card>();

  constructor(
    uiRoot: HTMLElement,
    private readonly save: SaveData,
    private readonly meta: MetaConfig,
    buy: (id: UpgradeId) => void,
    back: () => void,
  ) {
    this.root = screen(uiRoot, 'upgrades');
    const top = el('div', 'menu-top');
    top.append(iconButton('back', 'Kembali', back, 'btn-round small'), this.coins);
    const list = el('div', 'card-list');
    for (const id of UPGRADE_IDS) {
      const card = el('div', 'card');
      const text = el('div');
      const level = el('span', 'card-level');
      const effect = el('p');
      text.append(el('h2', '', meta.upgrades[id].name), level, effect);
      const b = button('', () => buy(id), 'btn btn-primary');
      card.append(text, b);
      list.append(card);
      this.cards.set(id, { level, effect, buy: b });
    }
    this.root.append(top, el('h1', 'screen-title', 'Upgrade'), list);
  }

  update(): void {
    const s = this.save;
    const now = runBonus(s.upgrades, this.meta);
    setText(this.coins, formatCoins(s.coins));
    for (const [id, card] of this.cards) {
      const level = s.upgrades[id];
      const maxed = level >= this.meta.maxUpgradeLevel;
      const cost = upgradeCost(level, this.meta);
      setText(card.level, `Lv ${level}${maxed ? ' (maks)' : ''}`);
      setText(card.effect, effectText(id, now));
      setText(card.buy, maxed ? 'Maks' : formatCoins(cost));
      card.buy.disabled = maxed || s.coins < cost;
      card.buy.setAttribute('aria-label', maxed ? 'Sudah maksimal' : `Beli seharga ${formatCoins(cost)} koin`);
    }
  }
}

function effectText(id: UpgradeId, b: ReturnType<typeof runBonus>): string {
  if (id === 'soldiers') return `Mulai dengan ${1 + b.soldiers} penjaga (+1 per level)`;
  const pct = Math.round(((id === 'damage' ? b.dmgMult : b.rateMult) - 1) * 100);
  return `+${pct}% sekarang (+5% per level)`;
}
