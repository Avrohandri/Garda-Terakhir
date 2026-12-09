import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Environment } from './environment';
import { GlowSprites } from './GlowSprites';
import type { Highway } from './highway';
import { PALETTE } from './palette';

const DROPS = 900;
const SPLASHES = 90;
const MOTES = 50;
/** Rain volume around the visible road (meters). */
const RAIN_X = 14;
const RAIN_TOP = 18;
const RAIN_NEAR = 8;
const RAIN_FAR = -50;
const FALL_SPEED = 24;
const WIND = -3;

/** Chance that a level gets a shower, and its timing (seconds of run time). */
const RAIN_CHANCE = 0.4;
const RAIN_START = [6, 30] as const;
const RAIN_LENGTH = [22, 45] as const;

const DRY_ASPHALT = new THREE.Color(0xffffff);
const WET_ASPHALT = new THREE.Color(0x707884);

/**
 * Purely cosmetic weather (never touches the simulation): golden-hour dust
 * motes, and a random rain shower per level with darker light, closer fog,
 * wet asphalt, splashes and lightning. `rain` and thunder are read by the
 * audio layer.
 */
export class Weather {
  readonly root = new THREE.Group();
  /** 0..1, eased. */
  rain = 0;
  private target = 0;
  private flash = 0;
  private nextBolt = 0;
  private thunderAt = -1;
  private thunderPending = false;
  private forced: boolean | null = null;

  // Current level's shower plan.
  private lastRunTime = Infinity;
  private planStart = Infinity;
  private planEnd = Infinity;

  private readonly drops: THREE.InstancedMesh;
  private readonly dx = new Float32Array(DROPS);
  private readonly dy = new Float32Array(DROPS);
  private readonly dz = new Float32Array(DROPS);
  private readonly splashes = new GlowSprites(SPLASHES);
  private readonly sx = new Float32Array(SPLASHES);
  private readonly sz = new Float32Array(SPLASHES);
  private readonly sLife = new Float32Array(SPLASHES);
  private nextSplash = 0;
  private readonly motes = new GlowSprites(MOTES);
  private readonly mx = new Float32Array(MOTES);
  private readonly my = new Float32Array(MOTES);
  private readonly mz = new Float32Array(MOTES);
  private readonly dropMaterial: THREE.MeshBasicMaterial;
  private readonly m = new THREE.Matrix4();
  private readonly tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.atan2(WIND, FALL_SPEED));
  private readonly pos = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private clock = 0;

  constructor(
    private readonly environment: Environment,
    private readonly highway: Highway,
  ) {
    this.root.name = 'weather';
    this.dropMaterial = new THREE.MeshBasicMaterial({
      color: 0xc8d4e6,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.drops = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, 0.9, 0.025), this.dropMaterial, DROPS);
    this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.drops.frustumCulled = false;
    this.drops.visible = false;
    for (let i = 0; i < DROPS; i++) {
      this.dx[i] = (Math.random() * 2 - 1) * RAIN_X;
      this.dy[i] = Math.random() * RAIN_TOP;
      this.dz[i] = RAIN_FAR + Math.random() * (RAIN_NEAR - RAIN_FAR);
    }
    for (let i = 0; i < MOTES; i++) {
      this.mx[i] = (Math.random() * 2 - 1) * 8;
      this.my[i] = 0.5 + Math.random() * 6;
      this.mz[i] = -40 + Math.random() * 46;
    }
    this.root.add(this.drops, this.splashes.mesh, this.motes.mesh);
  }

  /** Debug: force rain on/off, or null to go back to the random plan. */
  force(on: boolean | null): void {
    this.forced = on;
  }

  /** True once per lightning bolt, a moment after the flash (sound travels slower than light). */
  consumeThunder(): boolean {
    if (!this.thunderPending || this.clock < this.thunderAt) return false;
    this.thunderPending = false;
    return true;
  }

  update(game: Game, dt: number): void {
    this.clock += dt;
    this.plan(game);
    const run = game.state.time;
    const raining = this.forced ?? (run >= this.planStart && run < this.planEnd);
    this.target = raining ? 1 : 0;
    // Showers roll in over ~4 s and clear over ~6 s.
    const rate = this.target > this.rain ? 0.25 : 0.17;
    this.rain += Math.sign(this.target - this.rain) * Math.min(Math.abs(this.target - this.rain), rate * dt);

    this.updateLightning(dt);
    this.environment.setMood(this.rain, this.flash);
    this.highway.roadMaterial.color.copy(DRY_ASPHALT).lerp(WET_ASPHALT, this.rain * 0.8);
    this.highway.setLampGlow(0.45 + this.rain * 0.55);

    const scroll = game.state.paused ? 0 : game.scrollSpeed * dt;
    this.updateDrops(dt, scroll);
    this.updateSplashes(dt, scroll);
    this.updateMotes(dt, scroll);
  }

  /** A fresh run (time went back to ~0) rolls a new shower plan. */
  private plan(game: Game): void {
    const t = game.state.time;
    const restarted = t < this.lastRunTime;
    this.lastRunTime = t;
    if (!restarted) return;
    const inLevel = game.runner !== null && game.phase.state !== 'Menu';
    if (!inLevel || Math.random() > RAIN_CHANCE) {
      this.planStart = this.planEnd = Infinity;
      return;
    }
    this.planStart = RAIN_START[0] + Math.random() * (RAIN_START[1] - RAIN_START[0]);
    this.planEnd = this.planStart + RAIN_LENGTH[0] + Math.random() * (RAIN_LENGTH[1] - RAIN_LENGTH[0]);
  }

  private updateLightning(dt: number): void {
    this.flash = Math.max(0, this.flash - dt * 6);
    if (this.rain < 0.7) {
      this.nextBolt = this.clock + 3;
      return;
    }
    if (this.clock < this.nextBolt) return;
    this.flash = 1;
    this.nextBolt = this.clock + 6 + Math.random() * 9;
    this.thunderAt = this.clock + 0.3 + Math.random() * 1.2;
    this.thunderPending = true;
  }

  private updateDrops(dt: number, scroll: number): void {
    const visible = this.rain > 0.02;
    this.drops.visible = visible;
    this.dropMaterial.opacity = 0.55 * this.rain;
    if (!visible) return;
    // Thin out the drawn drops while the shower builds or clears.
    const count = Math.floor(DROPS * this.rain);
    for (let i = 0; i < count; i++) {
      let y = (this.dy[i] ?? 0) - FALL_SPEED * dt;
      let z = (this.dz[i] ?? 0) + WIND * dt + scroll;
      if (y < 0) {
        if (i % 6 === 0 && Math.abs(this.dx[i] ?? 0) < 4.5) this.splash(this.dx[i] ?? 0, z);
        y += RAIN_TOP;
        this.dx[i] = (Math.random() * 2 - 1) * RAIN_X;
      }
      if (z > RAIN_NEAR) z -= RAIN_NEAR - RAIN_FAR;
      this.dy[i] = y;
      this.dz[i] = z;
      this.pos.set(this.dx[i] ?? 0, y, z);
      this.m.compose(this.pos, this.tilt, this.one);
      this.drops.setMatrixAt(i, this.m);
    }
    this.drops.count = count;
    this.drops.instanceMatrix.needsUpdate = true;
  }

  private splash(x: number, z: number): void {
    const i = this.nextSplash;
    this.nextSplash = (i + 1) % SPLASHES;
    this.sx[i] = x;
    this.sz[i] = z;
    this.sLife[i] = 0.18;
  }

  private updateSplashes(dt: number, scroll: number): void {
    this.splashes.begin();
    for (let i = 0; i < SPLASHES; i++) {
      const life = (this.sLife[i] ?? 0) - dt;
      if (life <= 0) continue;
      this.sLife[i] = life;
      this.sz[i] = (this.sz[i] ?? 0) + scroll;
      const k = life / 0.18;
      this.splashes.add(this.sx[i] ?? 0, 0.06, this.sz[i] ?? 0, 0.35 * (1.4 - k), 0xbfd0e8, 0.6 * k);
    }
    this.splashes.end();
  }

  /** Dust motes drifting in the low sunlight; they fade out when it rains. */
  private updateMotes(dt: number, scroll: number): void {
    const strength = 1 - this.rain;
    this.motes.begin();
    if (strength > 0.02) {
      for (let i = 0; i < MOTES; i++) {
        let z = (this.mz[i] ?? 0) + scroll * 0.6;
        if (z > 6) z -= 46;
        this.mz[i] = z;
        const drift = Math.sin(this.clock * 0.7 + i * 1.3);
        const x = (this.mx[i] ?? 0) + drift * 0.4;
        const y = (this.my[i] ?? 0) + Math.sin(this.clock * 0.5 + i) * 0.3;
        const twinkle = 0.5 + 0.5 * Math.sin(this.clock * 2 + i * 2.1);
        this.motes.add(x, y, z, 0.12, PALETTE.lampGlow, 0.35 * strength * twinkle);
      }
    }
    this.motes.end();
    void dt;
  }
}
