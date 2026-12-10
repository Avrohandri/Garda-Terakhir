import { bossIndexForLevel, type BossVariant } from '../data';
import { UPGRADE_IDS, upgradeCost, type MetaConfig } from '../logic/upgrades';
import { ENEMY_KINDS } from '../entities/Zombies';
import { GHOST_LOOKS } from '../render/ghosts';
import { getPortraits } from '../render/portraits';
import type { SaveData } from '../save/SaveData';
import { el, formatCoins, iconButton, screen, setText, statPill } from './dom';
import { icon, type IconId } from './icons';

export interface MenuActions {
  play(level: number): void;
  openLevels(): void;
  openUpgrades(): void;
  openSettings(): void;
}

/**
 * Where the ghosts lurk behind the guard: two rows flanking him, the back row
 * smaller and darker. `x` = foot position (% of the stage width), `ground` and
 * `scale` (cqw per meter of real height) shrink with distance. Which ghost
 * stands where is shuffled every time the menu opens.
 */
const SLOTS = [
  { x: 27, ground: 36, scale: 16, back: true, side: -1 },
  { x: 73, ground: 36, scale: 16, back: true, side: 1 },
  { x: 12, ground: 13, scale: 25, back: false, side: -1 },
  { x: 88, ground: 13, scale: 25, back: false, side: 1 },
] as const;
/** Portraits frame a figure 1.24× its height, feet ~8 % above the bottom edge (render/portraits.ts). */
const FRAME = 1.24;
const FEET = 0.08;

/** Rank shown on the player card, one per region (boss) reached. */
const RANKS = ['Hansip', 'Jagabaya', 'Pendekar', 'Senopati', 'Panglima', 'Pahlawan'];

/**
 * Lobby (PRD 6), laid out like a mobile game home screen: player card and
 * coins on top, the logo, the guard on a podium with the ghosts lurking
 * behind and the next boss pinned beside him, and a bottom bar with a raised
 * Play button between Upgrade and the level map.
 */
export class MainMenu {
  readonly root: HTMLDivElement;
  private readonly coins = statPill('coin');
  private readonly rank = el('b');
  private readonly levelChip = el('span', 'player-level');
  private readonly xpFill = el('i');
  private readonly xpText = el('small');
  private readonly bossImg = el('img');
  private readonly bossRegion = el('small');
  private readonly bossName = el('b');
  private readonly playLevel = el('span', 'play-level');
  private readonly upgradeDot = el('i', 'badge-dot', '!');
  private readonly stage = el('div', 'menu-stage');
  private readonly avatar = el('img');
  private portraitsReady = false;
  private shownBoss = -1;
  private readonly lurkers: HTMLImageElement[] = [];

  constructor(
    uiRoot: HTMLElement,
    private readonly save: SaveData,
    private readonly levelCount: number,
    private readonly bosses: readonly BossVariant[],
    private readonly meta: MetaConfig,
    actions: MenuActions,
  ) {
    this.root = screen(uiRoot, 'menu');

    // Top bar: player card (opens the map), coins, settings.
    const player = el('button', 'player-card');
    player.type = 'button';
    player.setAttribute('aria-label', 'Peta level');
    const frame = el('span', 'player-avatar');
    this.avatar.alt = '';
    frame.append(this.avatar, this.levelChip);
    const info = el('span', 'player-info');
    const xp = el('span', 'xp-bar');
    xp.append(this.xpFill, icon('star'), this.xpText);
    info.append(this.rank, xp);
    player.append(frame, info);
    player.addEventListener('click', () => actions.openLevels());
    const top = el('div', 'menu-top');
    top.append(
      player,
      el('div', 'spacer'),
      this.coins.root,
      iconButton('gear', 'Pengaturan', () => actions.openSettings(), 'btn-round small btn-gear'),
    );

    const logo = el('h1', 'logo');
    logo.setAttribute('aria-label', 'Garda Terakhir');
    logo.append(el('span', 'logo-garda', 'GARDA'), el('span', 'logo-terakhir', 'TERAKHIR'));

    // Next boss, pinned to the stage like a wanted poster.
    const boss = el('button', 'boss-tag');
    boss.type = 'button';
    const bossText = el('span');
    bossText.append(this.bossRegion, this.bossName);
    const bossFrame = el('span', 'boss-frame');
    this.bossImg.alt = '';
    bossFrame.append(this.bossImg);
    boss.append(el('span', 'boss-label', 'BOSS'), bossFrame, bossText);
    boss.addEventListener('click', () => actions.openLevels());
    this.stage.append(boss);

    // Bottom bar.
    const play = el('button', 'btn-play');
    play.type = 'button';
    play.setAttribute('aria-label', 'Main');
    play.append(icon('play', 'play-icon'), this.playLevel);
    play.addEventListener('click', () => actions.play(this.save.unlocked));
    const nav = el('nav', 'menu-nav');
    nav.append(
      navButton('upgrade', 'Upgrade', () => actions.openUpgrades(), this.upgradeDot),
      play,
      navButton('map', 'Peta', () => actions.openLevels()),
    );

    this.root.append(el('div', 'menu-sky'), top, logo, this.stage, nav);
  }

  /** Called when the menu opens: a fresh line-up of ghosts. */
  reset(): void {
    if (this.portraitsReady) this.placeLurkers();
  }

  update(): void {
    if (!this.portraitsReady) this.buildStage();
    const { save } = this;
    setText(this.coins.value, formatCoins(save.coins));
    const stars = Object.values(save.stars).reduce((a, b) => a + b, 0);
    const maxStars = this.levelCount * 3;
    setText(this.xpText, `${stars}/${maxStars}`);
    this.xpFill.style.width = `${(100 * stars) / maxStars}%`;
    const region = bossIndexForLevel(save.unlocked, this.bosses.length);
    setText(this.rank, RANKS[Math.min(region, RANKS.length - 1)] ?? '');
    setText(this.levelChip, String(save.unlocked));
    setText(this.playLevel, `Level ${save.unlocked}`);
    this.upgradeDot.hidden = !UPGRADE_IDS.some((id) => {
      const level = save.upgrades[id];
      return level < this.meta.maxUpgradeLevel && save.coins >= upgradeCost(level, this.meta);
    });
    if (region !== this.shownBoss) {
      this.shownBoss = region;
      const boss = this.bosses[region];
      setText(this.bossRegion, `Wilayah ${region + 1}`);
      setText(this.bossName, boss?.name ?? '');
      this.bossImg.src = getPortraits()[boss?.id ?? 'pocong'];
    }
  }

  private placeLurkers(): void {
    const portraits = getPortraits();
    const boss = this.bosses[bossIndexForLevel(this.save.unlocked, this.bosses.length)]?.id;
    const ids = shuffled(ENEMY_KINDS.filter((id) => id !== boss));
    SLOTS.forEach((slot, i) => {
      const img = this.lurkers[i];
      const id = ids[i];
      if (!img || !id) return;
      const look = GHOST_LOOKS[id];
      const floats = look.motion === 'float' || look.motion === 'flame';
      const size = FRAME * (look.height + (floats ? 0.25 : 0)) * slot.scale * (0.94 + Math.random() * 0.12);
      const x = slot.x + (Math.random() - 0.5) * 4;
      img.src = portraits[id];
      img.style.width = `${size.toFixed(1)}cqw`;
      img.style.left = `${x.toFixed(1)}%`;
      img.style.bottom = `${(slot.ground - FEET * size).toFixed(1)}cqw`;
      // Portraits face left; the left-hand ghosts are mirrored so everyone faces the guard.
      img.style.transform = `translateX(-50%) scaleX(${slot.side < 0 ? -1 : 1})`;
      img.style.animationDelay = `${(-Math.random() * 3).toFixed(2)}s`;
      img.dataset.motion = look.motion;
    });
  }

  /** Portraits are rendered on first show (the WebGL work stays off the boot path). */
  private buildStage(): void {
    this.portraitsReady = true;
    const portraits = getPortraits();
    this.avatar.src = portraits.guard;
    for (const slot of SLOTS) {
      const img = el('img', `lurker${slot.back ? ' back' : ''}`);
      img.alt = '';
      img.draggable = false;
      this.lurkers.push(img);
      this.stage.prepend(img);
    }
    this.placeLurkers();
    const hero = el('img', 'stage-hero');
    hero.src = portraits.guard;
    hero.alt = '';
    hero.draggable = false;
    this.stage.append(el('i', 'stage-podium'), hero);
  }
}

/** Random line-up: four different ghosts (not the boss on the poster), true to their real sizes. */
function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

function navButton(id: IconId, label: string, onClick: () => void, badge?: HTMLElement): HTMLButtonElement {
  const b = el('button', 'nav-btn');
  b.type = 'button';
  b.append(icon(id), el('span', '', label));
  if (badge) b.append(badge);
  b.addEventListener('click', onClick);
  return b;
}
