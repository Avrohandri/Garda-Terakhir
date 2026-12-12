import { bossIndexForLevel, type BossVariant, type EnemyId } from '../data';
import type { LevelDef } from '../level/schema';
import { getPortraits } from '../render/portraits';
import type { SaveData } from '../save/SaveData';
import { button, el, iconButton, screen, setText, statPill } from './dom';
import { icon } from './icons';

export interface LevelSelectActions {
  play(level: number): void;
  back(): void;
}

const ENEMY_NAMES: Record<EnemyId, string> = {
  pocong: 'Pocong',
  kuntilanak: 'Kuntilanak',
  genderuwo: 'Genderuwo',
  tuyul: 'Tuyul',
  banaspati: 'Banaspati',
  babi: 'Babi Ngepet',
};

/** One-line hint shown on the card of the level where a ghost first appears. */
const ENEMY_TIPS: Record<EnemyId, string> = {
  pocong: 'Melompat lurus ke depan — tembak dari jauh.',
  kuntilanak: 'Melayang cepat dan suka datang dari dua sisi.',
  genderuwo: 'Raksasa ber-HP tebal — siapkan senjata kuat.',
  tuyul: 'Kecil tapi bergerombol — jangan biarkan lolos.',
  banaspati: 'Tengkorak api, sekali kena −2 penjaga.',
  babi: 'Menyeruduk lurus tanpa belok — menghindar ke lajur lain!',
};

/** Where each node sits across the map (fraction of the width), zig-zagging down the path. */
const NODE_X = [0.28, 0.72];

/**
 * Level map (new UI): a winding road of level nodes, grouped in chapters by
 * the giant ghost waiting at their end (the boss changes every level). Nodes
 * show done / current / locked and the best stars; tapping one opens a card
 * with the boss, the ghosts in that level, and Play.
 */
export class LevelSelect {
  readonly root: HTMLDivElement;
  private readonly stars = statPill('star', 'stars');
  private readonly map = el('div', 'map');
  private readonly track = el('div', 'map-track');
  private readonly path = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly nodes: HTMLButtonElement[] = [];
  private readonly card = el('div', 'level-card');
  private built = false;
  private drawnFor = '';

  constructor(
    uiRoot: HTMLElement,
    private readonly save: SaveData,
    private readonly levels: readonly LevelDef[],
    private readonly bosses: readonly BossVariant[],
    private readonly actions: LevelSelectActions,
  ) {
    this.root = screen(uiRoot, 'levels');
    const head = el('div', 'screen-head');
    head.append(iconButton('back', 'Kembali', () => actions.back(), 'btn-round small'), el('h1', 'banner', 'Pilih Level'), this.stars.root);
    this.path.classList.add('map-path');
    this.track.append(this.path);
    this.map.append(this.track);
    this.card.hidden = true;
    this.card.addEventListener('click', (e) => {
      if (e.target === this.card) this.card.hidden = true;
    });
    this.root.append(head, this.map, this.card);
  }

  /** Called when the screen opens: scroll the current level into view. */
  open(): void {
    this.card.hidden = true;
    this.drawnFor = '';
    requestAnimationFrame(() => {
      const current = this.nodes[this.save.unlocked - 1];
      if (!current) return;
      const offset = current.getBoundingClientRect().top - this.map.getBoundingClientRect().top;
      this.map.scrollTop += offset - this.map.clientHeight * 0.45;
    });
  }

  update(): void {
    if (!this.built) this.build();
    const total = Object.values(this.save.stars).reduce((a, b) => a + b, 0);
    setText(this.stars.value, `${total}/${this.levels.length * 3}`);
    this.nodes.forEach((node, i) => {
      const id = i + 1;
      const state = id < this.save.unlocked || (this.save.stars[String(id)] ?? 0) > 0 ? 'done' : id === this.save.unlocked ? 'current' : 'locked';
      if (node.dataset.state !== state) node.dataset.state = state;
      const best = this.save.stars[String(id)] ?? 0;
      node.querySelectorAll('.node-stars .icon').forEach((s, k) => s.classList.toggle('on', k < best));
    });
    // The path needs the laid-out node positions: draw it once the screen is visible.
    const key = `${this.map.clientWidth}x${this.save.unlocked}`;
    if (this.map.clientWidth > 0 && key !== this.drawnFor) {
      this.drawnFor = key;
      this.drawPath();
    }
  }

  private build(): void {
    this.built = true;
    const portraits = getPortraits();
    let chapter: HTMLElement = el('section');
    let chapterIndex = -1;
    this.levels.forEach((level, i) => {
      const bossIndex = bossIndexForLevel(level.id, this.bosses.length);
      if (bossIndex !== chapterIndex) {
        chapterIndex = bossIndex;
        const boss = this.bosses[bossIndex];
        chapter = el('section', `chapter chapter-${boss?.id ?? 'pocong'}`);
        const header = el('div', 'chapter-head');
        const img = el('img');
        img.src = portraits[boss?.id ?? 'pocong'];
        img.alt = '';
        const text = el('div');
        text.append(el('small', '', `Wilayah ${bossIndex + 1}`), el('b', '', boss?.name ?? ''));
        header.append(img, text, icon('skull', 'chapter-skull'));
        chapter.append(header);
        this.track.append(chapter);
      }
      const section = chapter;
      const node = el('button', 'level-node');
      node.type = 'button';
      node.style.setProperty('--x', String(NODE_X[i % 2]));
      node.setAttribute('aria-label', `Level ${level.id}`);
      const badge = el('span', 'node-badge');
      badge.append(el('b', '', String(level.id)), icon('lock', 'node-lock'));
      const stars = el('span', 'node-stars');
      for (let k = 0; k < 3; k++) stars.append(icon('star'));
      const pin = el('img', 'node-pin');
      pin.src = portraits.guard;
      pin.alt = '';
      node.append(pin, badge, stars);
      if (bossIndexForLevel(level.id + 1, this.bosses.length) !== bossIndex || level.id === this.levels.length) {
        node.append(icon('skull', 'node-boss'));
      }
      node.addEventListener('click', () => this.showCard(level));
      this.nodes.push(node);
      section.append(node);
    });
  }

  /** Dashed road through the node centers (an SVG behind the nodes). */
  private drawPath(): void {
    const w = this.track.clientWidth;
    const h = this.track.scrollHeight;
    const points = this.nodes.map((n) => {
      const badge = n.querySelector('.node-badge') as HTMLElement;
      let x = badge.offsetWidth / 2;
      let y = badge.offsetHeight / 2;
      for (let e: HTMLElement | null = badge; e && e !== this.track; e = e.offsetParent as HTMLElement | null) {
        x += e.offsetLeft;
        y += e.offsetTop;
      }
      return [x, y] as const;
    });
    let d = '';
    points.forEach(([x, y], i) => {
      if (i === 0) {
        d += `M${x},${y}`;
        return;
      }
      const [px, py] = points[i - 1] ?? [x, y];
      const my = (py + y) / 2;
      d += ` C${px},${my} ${x},${my} ${x},${y}`;
    });
    const reached = points.slice(0, this.save.unlocked);
    let done = '';
    reached.forEach(([x, y], i) => {
      if (i === 0) {
        done += `M${x},${y}`;
        return;
      }
      const [px, py] = reached[i - 1] ?? [x, y];
      const my = (py + y) / 2;
      done += ` C${px},${my} ${x},${my} ${x},${y}`;
    });
    this.path.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.path.setAttribute('width', String(w));
    this.path.setAttribute('height', String(h));
    this.path.innerHTML =
      `<path d="${d}" class="road-edge"/><path d="${d}" class="road"/>` + `<path d="${done}" class="road-done"/>`;
  }

  private showCard(level: LevelDef): void {
    const portraits = getPortraits();
    const locked = level.id > this.save.unlocked;
    const boss = this.bosses[bossIndexForLevel(level.id, this.bosses.length)];
    const best = this.save.stars[String(level.id)] ?? 0;
    const ghosts = ghostsIn(level);
    const seenBefore = new Set(this.levels.filter((l) => l.id < level.id).flatMap(ghostsIn));
    // The first level has nothing to compare with, so nothing is "new" there.
    const fresh = level.id > 1 ? ghosts.filter((id) => !seenBefore.has(id)) : [];

    const panel = el('div', 'card-panel');
    panel.append(iconButton('close', 'Tutup', () => (this.card.hidden = true), 'btn-round small card-close'));
    panel.append(el('h2', 'banner', `Level ${level.id}`));
    const stars = el('div', 'card-stars');
    for (let k = 0; k < 3; k++) stars.append(icon('star', k < best ? 'on' : ''));
    panel.append(stars);

    const bossRow = el('div', 'card-boss');
    const bossImg = el('img');
    bossImg.src = portraits[boss?.id ?? 'pocong'];
    bossImg.alt = '';
    const bossText = el('div');
    bossText.append(el('small', '', 'Boss'), el('b', '', boss?.name ?? ''), el('span', '', `Pukulan −${boss?.hitDamage ?? 0} penjaga`));
    bossRow.append(bossImg, bossText);
    panel.append(bossRow);

    const list = el('div', 'card-ghosts');
    for (const id of ghosts) {
      const item = el('div');
      const img = el('img');
      img.src = portraits[id];
      img.alt = '';
      item.append(img, el('span', '', ENEMY_NAMES[id]));
      if (fresh.includes(id)) {
        item.classList.add('is-new');
        item.append(el('i', 'new-badge', 'Baru!'));
      }
      list.append(item);
    }
    const total = level.segments.reduce((n, s) => n + (s.type === 'horde' ? s.count : 0), 0);
    panel.append(el('small', 'card-label', `${total.toLocaleString('id-ID')} hantu di jalan`), list);
    if (fresh.length > 0) {
      const tips = el('div', 'card-tips');
      for (const id of fresh) {
        const tip = el('p');
        tip.append(el('b', '', `Hantu baru: ${ENEMY_NAMES[id]}`), el('span', '', ENEMY_TIPS[id]));
        tips.append(tip);
      }
      panel.append(tips);
    }

    if (locked) {
      panel.append(el('p', 'card-locked', `Selesaikan level ${level.id - 1} dulu untuk membuka level ini.`));
    } else {
      const play = button('', () => this.actions.play(level.id), 'btn-play');
      play.setAttribute('aria-label', `Main level ${level.id}`);
      play.append(icon('play', 'play-icon'), el('span', 'play-level', `Level ${level.id}`));
      panel.append(play);
    }
    this.card.replaceChildren(panel);
    this.card.hidden = false;
  }
}

/** Ghost kinds that appear on a level's road, in order of first appearance. */
function ghostsIn(level: LevelDef): EnemyId[] {
  return [...new Set(level.segments.flatMap((s) => (s.type === 'horde' ? [s.enemy] : [])))];
}
