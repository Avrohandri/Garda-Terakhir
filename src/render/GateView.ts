import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Gate } from '../entities/Gates';
import { gateLabel, isHarmful } from '../logic/gateMath';
import { PALETTE } from './palette';

const PANEL_BOTTOM = 0.35;
const PANEL_HEIGHT = 1.9;
const POST_HEIGHT = 2.75;
const POST_SIZE = 0.32;
const CANVAS_W = 512;
const CANVAS_H = 184;
const HIT_FLASH = 0.07;
const FLIP_FLASH = 0.35;
const EXIT_TIME = 0.32;

interface Slot {
  group: THREE.Group;
  panel: THREE.Mesh;
  panelMat: THREE.MeshBasicMaterial;
  frameMat: THREE.MeshLambertMaterial;
  posts: [THREE.Mesh, THREE.Mesh];
  beam: THREE.Mesh;
  text: THREE.Mesh;
  textMat: THREE.MeshBasicMaterial;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  label: string;
  harmful: boolean | null;
  wasActive: boolean;
  gen: number;
  exitT: number;
  exit: 0 | 1 | 2;
}

/**
 * Red/blue gate banners with big operator labels (PRD 4.3 / 6). One reusable
 * visual per gate slot; the label texture is redrawn only when the value or
 * color changes. Hit flash, red→blue flip flash and a short burst / fade when
 * the gate leaves play.
 */
export class GateView {
  readonly root = new THREE.Group();
  private readonly slots: Slot[] = [];
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly planeGeo = new THREE.PlaneGeometry(1, 1);
  private readonly tmpColor = new THREE.Color();

  constructor(capacity: number) {
    this.root.name = 'gates';
    for (let i = 0; i < capacity; i++) this.slots.push(this.createSlot());
  }

  update(game: Game, alpha: number, dt: number): void {
    const list = game.gates.list;
    const time = game.state.time;
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const gate = list[i];
      if (!slot || !gate) continue;

      if (gate.active) {
        if (!slot.wasActive || slot.gen !== gate.gen) this.layout(slot, gate);
        slot.wasActive = true;
        slot.gen = gate.gen;
        slot.exit = 0;
        slot.group.visible = true;
        slot.group.position.z = gate.prevZ + (gate.z - gate.prevZ) * alpha;
        this.refreshLabel(slot, gate);
        this.animateLive(slot, gate, time);
      } else if (slot.wasActive) {
        // Gate just left play: start the exit animation.
        slot.wasActive = false;
        slot.exit = gate.exit;
        slot.exitT = 0;
        if (gate.exit === 0) slot.group.visible = false;
      } else if (slot.exit !== 0) {
        this.animateExit(slot, game, dt);
      }
    }
  }

  private layout(slot: Slot, gate: Gate): void {
    const w = gate.x1 - gate.x0;
    const cx = (gate.x0 + gate.x1) / 2;
    slot.group.position.x = cx;
    slot.group.scale.set(1, 1, 1);
    slot.panel.scale.set(w - POST_SIZE, PANEL_HEIGHT, 1);
    slot.panel.position.set(0, PANEL_BOTTOM + PANEL_HEIGHT / 2, 0);
    slot.posts[0].position.set(-w / 2, POST_HEIGHT / 2, 0);
    slot.posts[1].position.set(w / 2, POST_HEIGHT / 2, 0);
    slot.beam.scale.set(w + POST_SIZE, 0.22, POST_SIZE * 0.8);
    slot.beam.position.set(0, POST_HEIGHT - 0.11, 0);
    const textW = Math.min(w - POST_SIZE - 0.1, PANEL_HEIGHT * (CANVAS_W / CANVAS_H));
    slot.text.scale.set(textW, textW * (CANVAS_H / CANVAS_W), 1);
    slot.text.position.set(0, PANEL_BOTTOM + PANEL_HEIGHT / 2, 0.03);
    slot.panelMat.opacity = 0.55;
    slot.textMat.opacity = 1;
    slot.label = '';
    slot.harmful = null;
  }

  private refreshLabel(slot: Slot, gate: Gate): void {
    const label = gateLabel(gate);
    const harmful = isHarmful(gate);
    if (label === slot.label && harmful === slot.harmful) return;
    slot.label = label;
    slot.harmful = harmful;
    drawLabel(slot.ctx, label, harmful, gate.kind === 'power');
    slot.tex.needsUpdate = true;
    slot.panelMat.color.setHex(harmful ? PALETTE.gateRed : PALETTE.gateBlue);
    slot.frameMat.color.setHex(harmful ? PALETTE.gateRedDark : PALETTE.gateBlueDark);
  }

  private animateLive(slot: Slot, gate: Gate, time: number): void {
    const sinceFlip = time - gate.flipTime;
    const flipping = gate.flipTime >= 0 && sinceFlip < FLIP_FLASH;
    const hit = time - gate.lastHit < HIT_FLASH;
    const base = slot.harmful ? PALETTE.gateRed : PALETTE.gateBlue;
    this.tmpColor.setHex(base);
    if (flipping) this.tmpColor.lerp(WHITE, 1 - sinceFlip / FLIP_FLASH);
    else if (hit) this.tmpColor.lerp(WHITE, 0.35);
    slot.panelMat.color.copy(this.tmpColor);
    slot.panelMat.opacity = flipping ? 0.85 : hit ? 0.68 : 0.55;
    // Punch the label on every value change / flip.
    const punch = flipping ? 1 + 0.35 * (1 - sinceFlip / FLIP_FLASH) : hit ? 1.06 : 1;
    slot.text.scale.y = Math.abs(slot.text.scale.x) * (CANVAS_H / CANVAS_W) * punch;
  }

  private animateExit(slot: Slot, game: Game, dt: number): void {
    slot.exitT += dt;
    const k = Math.min(slot.exitT / EXIT_TIME, 1);
    const frozen = game.state.paused || game.phase.state === 'Lose';
    if (!frozen) slot.group.position.z += game.tuning.world.scrollSpeed * dt;
    if (slot.exit === 1) {
      // Chosen gate bursts: swell and fade (particles come in M7).
      const s = 1 + 0.5 * k;
      slot.group.scale.set(s, s, s);
    } else {
      // Discarded partner sinks and fades.
      slot.group.position.y = -1.5 * k * k;
    }
    slot.panelMat.opacity = 0.55 * (1 - k);
    slot.textMat.opacity = 1 - k;
    if (k >= 1) {
      slot.exit = 0;
      slot.group.visible = false;
      slot.group.position.y = 0;
      slot.group.scale.set(1, 1, 1);
    }
  }

  private createSlot(): Slot {
    const group = new THREE.Group();
    group.visible = false;

    const panelMat = new THREE.MeshBasicMaterial({
      color: PALETTE.gateBlue,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const panel = new THREE.Mesh(this.planeGeo, panelMat);
    group.add(panel);

    const frameMat = new THREE.MeshLambertMaterial({ color: PALETTE.gateBlueDark });
    const postA = new THREE.Mesh(this.boxGeo, frameMat);
    const postB = new THREE.Mesh(this.boxGeo, frameMat);
    postA.scale.set(POST_SIZE, POST_HEIGHT, POST_SIZE);
    postB.scale.set(POST_SIZE, POST_HEIGHT, POST_SIZE);
    const beam = new THREE.Mesh(this.boxGeo, frameMat);
    group.add(postA, postB, beam);

    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_W;
    canvas.height = CANVAS_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const textMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const text = new THREE.Mesh(this.planeGeo, textMat);
    text.renderOrder = 2;
    panel.renderOrder = 1;
    group.add(text);

    this.root.add(group);
    return {
      group,
      panel,
      panelMat,
      frameMat,
      posts: [postA, postB],
      beam,
      text,
      textMat,
      ctx,
      tex,
      label: '',
      harmful: null,
      wasActive: false,
      gen: -1,
      exitT: 0,
      exit: 0,
    };
  }
}

const WHITE = new THREE.Color(0xffffff);

/** Big operator label with a thick white outline (PRD 4.3: readable from far away). */
function drawLabel(ctx: CanvasRenderingContext2D, label: string, harmful: boolean, power: boolean): void {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const fill = harmful ? '#b0121c' : '#0b4bb3';
  const size = power ? 74 : 150;
  ctx.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  let x = CANVAS_W / 2;
  if (power) {
    // Bullet icon (PRD 4.3: power gates show a bullet).
    const iconW = 46;
    const textW = ctx.measureText(label).width;
    const total = iconW + 16 + textW;
    const left = (CANVAS_W - total) / 2;
    drawBulletIcon(ctx, left, CANVAS_H / 2, iconW, fill);
    x = left + iconW + 16 + textW / 2;
  }
  ctx.lineWidth = power ? 14 : 22;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText(label, x, CANVAS_H / 2 + 6);
  ctx.fillStyle = fill;
  ctx.fillText(label, x, CANVAS_H / 2 + 6);
}

function drawBulletIcon(ctx: CanvasRenderingContext2D, left: number, cy: number, w: number, fill: string): void {
  const h = w * 1.9;
  const top = cy - h / 2;
  ctx.beginPath();
  ctx.moveTo(left, top + w * 0.55);
  ctx.quadraticCurveTo(left + w / 2, top - w * 0.15, left + w, top + w * 0.55);
  ctx.lineTo(left + w, top + h);
  ctx.lineTo(left, top + h);
  ctx.closePath();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
}
