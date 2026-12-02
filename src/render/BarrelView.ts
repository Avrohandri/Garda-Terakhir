import * as THREE from 'three';
import { GameEvent } from '../core/EventQueue';
import type { Game } from '../core/Game';
import type { BarrelKind } from '../data';
import type { Barrel } from '../entities/Barrels';
import { boxAt, merge } from './geometry';
import { PALETTE } from './palette';
import { drawReward } from './rewardIcons';

const LABEL_W = 256;
const LABEL_H = 320;
const HIT_FLASH = 0.06;
const EXIT_TIME = 0.3;
const FLYER_COUNT = 8;
const FLY_TIME = 0.55;

/** Model height per kind (label floats above it). */
const MODEL_TOP: Record<BarrelKind, number> = { barrel: 1.35, stack: 2.5, tire: 1.25 };

interface Slot {
  group: THREE.Group;
  models: Record<BarrelKind, THREE.Mesh>;
  material: THREE.MeshLambertMaterial;
  label: THREE.Sprite;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  shownHp: number;
  shownGiven: number;
  wasActive: boolean;
  gen: number;
  exit: 0 | 1 | 2;
  exitT: number;
}

interface Flyer {
  sprite: THREE.Sprite;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  t: number;
  fromX: number;
  fromZ: number;
}

/**
 * Barrels, Reward Stacks and Tire Stacks with a floating HP number and the
 * reward icon on top (PRD 4.4). Hit flash, burst on destruction, tip-over on
 * crash, and reward icons that fly into the squad when paid out (PRD 6).
 */
export class BarrelView {
  readonly root = new THREE.Group();
  private readonly slots: Slot[] = [];
  private readonly flyers: Flyer[] = [];
  private nextFlyer = 0;
  private readonly geometries: Record<BarrelKind, THREE.BufferGeometry>;

  constructor(capacity: number) {
    this.root.name = 'barrels';
    this.geometries = { barrel: createBarrelGeometry(), stack: createStackGeometry(), tire: createTireGeometry() };
    for (let i = 0; i < capacity; i++) this.slots.push(this.createSlot());
    for (let i = 0; i < FLYER_COUNT; i++) this.flyers.push(this.createFlyer());
  }

  update(game: Game, alpha: number, squadX: number, dt: number): void {
    this.consumeEvents(game);
    const list = game.barrels.list;
    const time = game.state.time;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const b = list[i];
      if (!slot || !b) continue;
      if (b.active) {
        if (!slot.wasActive || slot.gen !== b.gen) this.layout(slot, b);
        slot.wasActive = true;
        slot.gen = b.gen;
        slot.group.visible = true;
        slot.group.position.set(b.x, 0, b.prevZ + (b.z - b.prevZ) * alpha);
        this.refreshLabel(slot, b, game);
        const flash = time - b.lastHit < HIT_FLASH;
        slot.material.emissive.setScalar(flash ? 0.45 : 0);
        // Small shudder while being hit.
        slot.models[b.kind].rotation.z = flash ? Math.sin(time * 90) * 0.04 : 0;
      } else if (slot.wasActive) {
        slot.wasActive = false;
        slot.exit = b.exit;
        slot.exitT = 0;
        slot.material.emissive.setScalar(0);
        if (b.exit === 0) slot.group.visible = false;
      } else if (slot.exit !== 0) {
        this.animateExit(slot, game, dt);
      }
    }
    this.updateFlyers(game, squadX, dt);
  }

  private layout(slot: Slot, b: Barrel): void {
    for (const kind of Object.keys(slot.models) as BarrelKind[]) slot.models[kind].visible = kind === b.kind;
    slot.group.scale.set(1, 1, 1);
    slot.group.rotation.set(0, 0, 0);
    const top = MODEL_TOP[b.kind];
    const scale = b.kind === 'stack' ? 3.4 : 2.9;
    slot.label.scale.set(scale, scale * (LABEL_H / LABEL_W), 1);
    slot.label.position.set(0, top + (scale * (LABEL_H / LABEL_W)) / 2 - 0.1, 0);
    slot.label.material.opacity = 1;
    slot.shownHp = -1;
    slot.shownGiven = -1;
  }

  private refreshLabel(slot: Slot, b: Barrel, game: Game): void {
    const hp = Math.max(0, Math.ceil(b.hp));
    if (hp === slot.shownHp && b.given === slot.shownGiven) return;
    slot.shownHp = hp;
    slot.shownGiven = b.given;
    const ctx = slot.ctx;
    ctx.clearRect(0, 0, LABEL_W, LABEL_H);

    const next = b.rewards[b.given];
    if (next) {
      drawReward(ctx, next, game.data.weapons, LABEL_W / 2, 92, 150);
      const left = b.rewards.length - b.given;
      if (b.rewards.length > 1) {
        ctx.font = '800 34px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(15,20,30,0.85)';
        ctx.strokeText(`×${left}`, LABEL_W - 8, 30);
        ctx.fillStyle = '#ffd23a';
        ctx.fillText(`×${left}`, LABEL_W - 8, 30);
      }
    }
    ctx.font = '900 92px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 16;
    ctx.strokeStyle = 'rgba(15,20,30,0.9)';
    ctx.strokeText(String(hp), LABEL_W / 2, LABEL_H - 60);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(hp), LABEL_W / 2, LABEL_H - 60);
    slot.tex.needsUpdate = true;
  }

  private animateExit(slot: Slot, game: Game, dt: number): void {
    slot.exitT += dt;
    const k = Math.min(slot.exitT / EXIT_TIME, 1);
    const frozen = game.state.paused || game.phase.state === 'Lose';
    if (!frozen) slot.group.position.z += game.tuning.world.scrollSpeed * dt;
    if (slot.exit === 1) {
      // Shot to pieces: pop up then shrink away (particles come in M7).
      const s = k < 0.3 ? 1 + k : 1.3 * (1 - (k - 0.3) / 0.7);
      slot.group.scale.setScalar(Math.max(0.001, s));
    } else {
      // Crashed into the squad: tip over and sink.
      slot.group.rotation.x = 1.2 * k;
      slot.group.position.y = -1.2 * k * k;
    }
    slot.label.material.opacity = 1 - k;
    if (k >= 1) {
      slot.exit = 0;
      slot.group.visible = false;
    }
  }

  private consumeEvents(game: Game): void {
    const e = game.events;
    for (let k = 0; k < e.length; k++) {
      if (e.type[k] !== GameEvent.RewardGiven) continue;
      const code = e.a[k] ?? 0;
      const barrel = game.barrels.list[Math.floor(code / 4)];
      const reward = barrel?.rewards[code % 4];
      if (!reward) continue;
      const f = this.flyers[this.nextFlyer];
      this.nextFlyer = (this.nextFlyer + 1) % FLYER_COUNT;
      if (!f) continue;
      f.ctx.clearRect(0, 0, LABEL_W, LABEL_W);
      drawReward(f.ctx, reward, game.data.weapons, LABEL_W / 2, LABEL_W / 2, 180);
      f.tex.needsUpdate = true;
      f.t = 0;
      f.fromX = e.x[k] ?? 0;
      f.fromZ = e.z[k] ?? 0;
      f.sprite.visible = true;
    }
  }

  /** Reward icons arc from the barrel into the squad. */
  private updateFlyers(game: Game, squadX: number, dt: number): void {
    for (const f of this.flyers) {
      if (!f.sprite.visible) continue;
      f.t += dt;
      const k = Math.min(f.t / FLY_TIME, 1);
      const ease = 1 - (1 - k) * (1 - k);
      const x = f.fromX + (squadX - f.fromX) * ease;
      const z = f.fromZ + (0 - f.fromZ) * ease;
      const y = 2.5 + Math.sin(k * Math.PI) * 2.5 - k * 1.2;
      f.sprite.position.set(x, y, z);
      const s = 2.2 * (k < 0.15 ? 0.6 + k * 2.7 : 1 - (k - 0.15) * 0.6);
      f.sprite.scale.set(s, s, 1);
      if (k >= 1) f.sprite.visible = false;
    }
    void game;
  }

  private createSlot(): Slot {
    const group = new THREE.Group();
    group.visible = false;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff });
    material.emissive.setScalar(0);
    const models = {
      barrel: new THREE.Mesh(this.geometries.barrel, material),
      stack: new THREE.Mesh(this.geometries.stack, material),
      tire: new THREE.Mesh(this.geometries.tire, material),
    };
    group.add(models.barrel, models.stack, models.tire);

    const canvas = document.createElement('canvas');
    canvas.width = LABEL_W;
    canvas.height = LABEL_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    label.renderOrder = 3;
    group.add(label);

    this.root.add(group);
    return {
      group,
      models,
      material,
      label,
      ctx,
      tex,
      shownHp: -1,
      shownGiven: -1,
      wasActive: false,
      gen: -1,
      exit: 0,
      exitT: 0,
    };
  }

  private createFlyer(): Flyer {
    const canvas = document.createElement('canvas');
    canvas.width = LABEL_W;
    canvas.height = LABEL_W;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }),
    );
    sprite.visible = false;
    sprite.renderOrder = 10;
    this.root.add(sprite);
    return { sprite, ctx, tex, t: 0, fromX: 0, fromZ: 0 };
  }
}

function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const color = new THREE.Color(hex);
  const count = geo.attributes.position?.count ?? 0;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function cylinder(r: number, h: number, y: number, hex: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, 16, 1);
  g.translate(0, y, 0);
  return paint(g, hex);
}

/** Explosive-red oil drum with dark bands. */
function createBarrelGeometry(): THREE.BufferGeometry {
  return merge([
    cylinder(0.66, 1.3, 0.65, PALETTE.barrelRed),
    cylinder(0.69, 0.1, 0.3, PALETTE.barrelBand),
    cylinder(0.69, 0.1, 1.0, PALETTE.barrelBand),
    cylinder(0.5, 0.04, 1.32, PALETTE.barrelBand),
  ]);
}

/** Reward Stack: three stacked crates, widest at the bottom. */
function createStackGeometry(): THREE.BufferGeometry {
  return merge([
    paint(boxAt(2.3, 0.85, 1.7, 0, 0.425, 0), PALETTE.crateRed),
    paint(boxAt(2.36, 0.12, 1.76, 0, 0.82, 0), PALETTE.crateTrim),
    paint(boxAt(1.9, 0.8, 1.45, 0, 1.25, 0), PALETTE.crateRedDark),
    paint(boxAt(1.96, 0.12, 1.5, 0, 1.62, 0), PALETTE.crateTrim),
    paint(boxAt(1.5, 0.8, 1.2, 0, 2.05, 0), PALETTE.crateRed),
  ]);
}

/** Tire Stack: four tyres piled up. */
function createTireGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const t = new THREE.TorusGeometry(0.62, 0.27, 8, 18);
    t.rotateX(Math.PI / 2);
    t.translate((k % 2) * 0.06 - 0.03, 0.27 + k * 0.32, (k % 3) * 0.04);
    parts.push(paint(t, PALETTE.tire));
  }
  return merge(parts);
}
