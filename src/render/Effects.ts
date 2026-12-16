import * as THREE from 'three';
import { GAME_FONT, stickerText } from './canvasText';
import { GameEvent } from '../core/EventQueue';
import type { Game } from '../core/Game';
import type { BarrelKind, EnemyId } from '../data';
import { RateLimiter, writeDigits } from '../logic/feel';
import { GlowSprites } from './GlowSprites';
import { PALETTE } from './palette';
import { GHOST_COLORS } from './ghosts';
import { toonMaterial } from './toon';
import { ENEMY_KINDS } from '../entities/Zombies';

/** How big each ghost's kill burst is, roughly following its body size. */
const POOF_SIZE: Record<EnemyId, number> = {
  pocong: 1,
  kuntilanak: 1,
  tuyul: 0.7,
  banaspati: 1,
  babi: 1.2,
  genderuwo: 1.6,
};

const PARTICLES = 600;
/** Glowing sparks and short impact flashes (unlit, additive). */
const SPARKS = 400;
const GRAVITY = -16;
const NUMBERS = 48;
const DIGITS = 4;
const NUMBER_LIFE = 0.75;
const DIGIT_W = 96;
const DIGIT_H = 128;
/** Damage number tints by size: normal, big (≥ 50), huge (≥ 150). */
const NUMBER_TINTS = [0xffe98a, 0xffa424, 0xff4b36] as const;
const NUMBER_SCALES = [1.1, 1.4, 1.75] as const;

const BARREL_COLORS: Record<BarrelKind, readonly number[]> = {
  barrel: [PALETTE.drum, PALETTE.drumBand, 0xffb347],
  stack: [PALETTE.wood, PALETTE.woodLight, PALETTE.sack],
  barricade: [PALETTE.sandbag, PALETTE.sackDark, PALETTE.bamboo],
};
const DUST = [0xcbb99f, 0xa89780, 0xe0d2bb];
/** Expanding shockwave rings on the road (gates, recruits, blasts, boss slams). */
const RINGS = 24;
const GOLD = 0xffd24a;
/** A ghost's soul wisp: pale blue-white, drifting up as it fades. */
const WISP = 0xd8f0ff;

/**
 * Cosmetic bursts driven by simulation events (PRD 6 game feel): debris
 * particles, coins popping off kills, and floating damage numbers.
 * Two InstancedMeshes (= 2 draw calls), fixed pools, no allocation per frame.
 */
export class Effects {
  readonly root = new THREE.Group();

  // Particles (struct of arrays).
  private readonly px = new Float32Array(PARTICLES);
  private readonly py = new Float32Array(PARTICLES);
  private readonly pz = new Float32Array(PARTICLES);
  private readonly vx = new Float32Array(PARTICLES);
  private readonly vy = new Float32Array(PARTICLES);
  private readonly vz = new Float32Array(PARTICLES);
  private readonly life = new Float32Array(PARTICLES);
  private readonly maxLife = new Float32Array(PARTICLES).fill(1);
  private readonly size = new Float32Array(PARTICLES);
  private readonly spin = new Float32Array(PARTICLES);
  /** Particle colors (RGB), kept apart because live particles are compacted when drawn. */
  private readonly rgb = new Float32Array(PARTICLES * 3);
  private nextParticle = 0;
  private readonly particles: THREE.InstancedMesh;

  // Sparks: glowing points with gravity; size 0 marks a still flash.
  private readonly sx = new Float32Array(SPARKS);
  private readonly sy = new Float32Array(SPARKS);
  private readonly sz = new Float32Array(SPARKS);
  private readonly svx = new Float32Array(SPARKS);
  private readonly svy = new Float32Array(SPARKS);
  private readonly svz = new Float32Array(SPARKS);
  private readonly sLife = new Float32Array(SPARKS);
  private readonly sMax = new Float32Array(SPARKS).fill(1);
  private readonly sSize = new Float32Array(SPARKS);
  private readonly sColor = new Uint32Array(SPARKS);
  private readonly sGravity = new Float32Array(SPARKS);
  /** Height ÷ width: 1 = round glow, more = a light streak shooting up. */
  private readonly sTall = new Float32Array(SPARKS).fill(1);
  private nextSpark = 0;
  private readonly glow = new GlowSprites(SPARKS);
  private readonly impactBudget = new RateLimiter(90, 10);
  private readonly chipBudget = new RateLimiter(30, 6);
  /** Full "poof" kills per second; past that, kills get the light version (big hordes die in waves). */
  private readonly poofBudget = new RateLimiter(36, 12);
  private readonly muzzleBudget = new RateLimiter(70, 12);

  // Rings: flat additive circles that grow and fade.
  private readonly rx = new Float32Array(RINGS);
  private readonly ry = new Float32Array(RINGS);
  private readonly rz = new Float32Array(RINGS);
  private readonly rAge = new Float32Array(RINGS).fill(1);
  private readonly rLife = new Float32Array(RINGS).fill(1);
  private readonly rSize = new Float32Array(RINGS);
  private readonly rColor = new Uint32Array(RINGS);
  private nextRing = 0;
  private readonly rings: THREE.InstancedMesh;

  // Damage numbers: each uses up to DIGITS digit quads.
  private readonly nx = new Float32Array(NUMBERS);
  private readonly ny = new Float32Array(NUMBERS);
  private readonly nz = new Float32Array(NUMBERS);
  private readonly nAge = new Float32Array(NUMBERS).fill(NUMBER_LIFE);
  private readonly nLen = new Uint8Array(NUMBERS);
  private readonly nDigits = new Uint8Array(NUMBERS * DIGITS);
  /** 0 normal, 1 big, 2 huge (tint + size). */
  private readonly nBig = new Uint8Array(NUMBERS);
  /** Sideways drift (m/s) so numbers fan out instead of stacking in a column. */
  private readonly nDrift = new Float32Array(NUMBERS);
  private readonly nValue = new Float32Array(NUMBERS);
  private nextNumber = 0;
  private readonly numbers: THREE.InstancedMesh;
  private readonly digitAttr: THREE.InstancedBufferAttribute;
  private readonly alphaAttr: THREE.InstancedBufferAttribute;
  private readonly numberBudget = new RateLimiter(40, 6);
  private readonly scratchDigits = new Uint8Array(DIGITS);
  /** Boss hits pile up on one spot, so they are summed and shown a few times per second. */
  private bossDamage = 0;
  private bossTimer = 0;
  /** Seconds until the next red pulse ring under an enraged boss. */
  private ragePulse = 0;

  private readonly m = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly right = new THREE.Vector3();
  private readonly camPos = new THREE.Vector3();
  private clock = 0;

  /** Fraction of a coin earned by kills that has not hopped up yet. */
  private coinShare = 0;

  constructor() {
    this.root.name = 'effects';
    this.particles = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      toonMaterial({ color: 0xffffff }),
      PARTICLES,
    );
    this.particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particles.setColorAt(0, this.color.set(0xffffff));
    this.particles.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    this.particles.frustumCulled = false;
    this.particles.count = 0;
    this.root.add(this.particles);
    this.root.add(this.glow.mesh);

    const ringGeo = new THREE.PlaneGeometry(2, 2);
    ringGeo.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(ringGeo, createRingMaterial(), RINGS);
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.setColorAt(0, this.color.set(0xffffff));
    this.rings.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 14;
    this.rings.count = 0;
    this.root.add(this.rings);

    const geo = new THREE.PlaneGeometry(0.66, 0.88);
    this.digitAttr = new THREE.InstancedBufferAttribute(new Float32Array(NUMBERS * DIGITS), 1);
    this.alphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(NUMBERS * DIGITS), 1);
    this.digitAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aDigit', this.digitAttr);
    geo.setAttribute('aAlpha', this.alphaAttr);
    this.numbers = new THREE.InstancedMesh(geo, createDigitMaterial(), NUMBERS * DIGITS);
    this.numbers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.numbers.setColorAt(0, this.color.set(0xffffff));
    this.numbers.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    this.numbers.frustumCulled = false;
    this.numbers.renderOrder = 20;
    this.numbers.count = 0;
    this.root.add(this.numbers);
  }

  /** `dt` = cosmetic frame time (slowed during slow-motion). */
  update(game: Game, camera: THREE.Camera, dt: number): void {
    this.clock += dt;
    this.consume(game);
    this.bossTimer -= dt;
    if (this.bossDamage > 0 && this.bossTimer <= 0) {
      const b = game.boss;
      this.spawnNumber(b.x + (Math.random() - 0.5) * 2.4, b.z + 0.5, this.bossDamage, 3.2);
      this.bossDamage = 0;
      this.bossTimer = 0.15;
    }
    // An enraged boss throbs: a red ring pulses out under it.
    this.ragePulse -= dt;
    if (game.boss.active && game.boss.enraged && this.ragePulse <= 0) {
      this.ring(game.boss.x, 0.06, game.boss.z, 4.2, 0xff2a1a, 0.55);
      this.ragePulse = 0.45;
    }
    this.drawParticles(game, dt);
    this.drawSparks(game, dt);
    this.drawRings(game, dt);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.camPos.setFromMatrixPosition(camera.matrixWorld);
    this.drawNumbers(dt);
  }

  private consume(game: Game): void {
    const e = game.events;
    for (let k = 0; k < e.length; k++) {
      const x = e.x[k] ?? 0;
      const z = e.z[k] ?? 0;
      const a = e.a[k] ?? 0;
      switch (e.type[k]) {
        case GameEvent.BulletHit: {
          const b = game.boss;
          if (b.active && (x - b.x) ** 2 + (z - b.z) ** 2 < 9) this.bossDamage += a;
          else if (this.numberBudget.take(this.clock)) this.spawnNumber(x, z, a);
          if (this.impactBudget.take(this.clock)) this.impact(game, x, z);
          break;
        }
        case GameEvent.ZombieKilled: {
          const kind = ENEMY_KINDS[a] ?? 'pocong';
          if (this.poofBudget.take(this.clock)) this.poof(x, z, GHOST_COLORS[kind], POOF_SIZE[kind], kind === 'banaspati' ? 0xff9a3a : WISP);
          else this.burst(x, 0.9, z, 4, GHOST_COLORS[kind], 3, 0.12, 0.5);
          // Kills are worth fractions of a coin: one hops up each time they add up to a whole one.
          this.coinShare += game.data.enemies.types[kind].coin;
          for (let n = 0; this.coinShare >= 1 && n < 3; n++) {
            this.coinShare -= 1;
            this.coin(x, z);
          }
          break;
        }
        case GameEvent.ZombieContact:
          this.burst(x, 0.8, z, 6, [PALETTE.tierTeal, PALETTE.batikSoga, PALETTE.batikCream], 3.5, 0.1, 0.45);
          this.ring(x, 0.08, z, 1.6, 0xff3a2a, 0.3); // a red flash where the squad got hurt
          break;
        case GameEvent.GatePassed: {
          const colors = a < 0 ? [PALETTE.gateRed, PALETTE.gateRedDark, 0xffffff] : [PALETTE.gateBlue, PALETTE.gateBlueDark, 0xffffff];
          for (let i = 0; i < 30; i++) {
            this.spawn(x + (Math.random() - 0.5) * 4, 0.4 + Math.random() * 2, z, colors, 5, 0.16, 0.7);
          }
          // The squad bursts through: a ring at its feet, light streaks on a good gate.
          const ringColor = a < 0 ? 0xff4a3a : 0x5ab8ff;
          this.ring(game.state.squadX, 0.08, -0.6, 3.4, ringColor, 0.5);
          if (a > 0) for (let i = 0; i < 8; i++) this.beam(game.state.squadX + (Math.random() - 0.5) * 3, -0.6 + (Math.random() - 0.5) * 2, 0x9fd6ff);
          break;
        }
        case GameEvent.BarrelDestroyed: {
          const kind = game.barrels.list[a]?.kind ?? 'barrel';
          this.burst(x, 0.8, z, 26, BARREL_COLORS[kind], 7, 0.22, 0.9);
          // Fireball and a shower of sparks.
          for (let i = 0; i < 6; i++) {
            this.spark(x + (Math.random() - 0.5) * 1.2, 0.8 + Math.random(), z + (Math.random() - 0.5) * 1.2, 0, 1.5, 0, 2.6, 0xff8a2a, 0.35, 0);
          }
          for (let i = 0; i < 24; i++) this.sparkBurst(x, 1, z, 9, 0xffc44a);
          this.ring(x, 0.1, z, 3.6, 0xffa040, 0.45);
          this.spark(x, 1, z, 0, 0, 0, 4.2, 0xfff0c0, 0.12, 0);
          break;
        }
        case GameEvent.BarrelCrashed:
          this.burst(x, 0.3, z, 12, DUST, 3, 0.2, 0.6);
          this.ring(x, 0.08, z, 2.6, 0xff3a2a, 0.4);
          break;
        case GameEvent.RewardGiven:
          this.burst(x, 2.2, z, 10, [0xffd23a, 0xfff2b0], 3, 0.1, 0.6);
          this.ring(x, 0.08, z, 2, GOLD, 0.35); // a gold ring marks where the prize popped out
          break;
        case GameEvent.BossAttack:
          this.burst(x, 0.2, z + 1.8, 18, DUST, 5, 0.25, 0.7);
          this.ring(x, 0.1, z + 1.8, game.boss.enraged ? 6 : 5, game.boss.enraged ? 0xff6a4a : 0xffe2b0, 0.5);
          break;
        case GameEvent.BossKilled:
          this.burst(x, 2.5, z, 70, GHOST_COLORS[game.data.enemies.bosses[game.boss.kind]?.id ?? 'genderuwo'], 9, 0.3, 1.4);
          for (let i = 0; i < 40; i++) this.sparkBurst(x, 2.5, z, 11, 0xffd27a);
          this.ring(x, 0.1, z, 7, GOLD, 0.8);
          this.ring(x, 0.12, z, 4.5, 0xffffff, 0.5);
          for (let i = 0; i < 16; i++) this.beam(x + (Math.random() - 0.5) * 4, z + (Math.random() - 0.5) * 3, GOLD);
          break;
      }
    }
  }

  /** Where a bullet lands: a brief flash, a few sparks, and chips off barrels. */
  private impact(game: Game, x: number, z: number): void {
    const y = game.tuning.combat.muzzleHeight * (0.8 + Math.random() * 0.3);
    // Neon yellow like the lasers that cause them.
    this.spark(x, y, z + 0.3, 0, 0, 0, 0.9, 0xfff08a, 0.07, 0);
    for (let i = 0; i < 3; i++) this.sparkBurst(x, y, z + 0.3, 5, 0xffd21a);
    if (!this.chipBudget.take(this.clock)) return;
    for (const bar of game.barrels.list) {
      if (!bar.active || (bar.x - x) ** 2 + (bar.z - z) ** 2 > (bar.radius + 0.5) ** 2) continue;
      this.burst(x, y, bar.z + bar.radius * 0.6, 2, BARREL_COLORS[bar.kind], 4, 0.1, 0.5);
      break;
    }
  }

  /**
   * A ghost bursts: a white flash, its cloth/fur flying apart in chunks, and a
   * soul wisp or two drifting up (an ember for the banaspati fireball).
   */
  private poof(x: number, z: number, colors: readonly number[], size: number, wisp: number): void {
    this.spark(x, 1, z + 0.2, 0, 0, 0, 1.9 * size, 0xffffff, 0.1, 0);
    this.burst(x, 1, z, Math.round(7 * size), colors, 5.5, 0.15 * size, 0.55);
    for (let i = 0; i < 2; i++) {
      this.spark(x + (Math.random() - 0.5) * 0.5, 1.2, z, (Math.random() - 0.5) * 0.8, 1.5 + Math.random(), 0, 0.5 * size, wisp, 0.5, 2.5, 1.8);
    }
  }

  /** Sparks spitting out of a gun muzzle as it fires (forward and up). */
  muzzle(x: number, y: number, z: number): void {
    if (!this.muzzleBudget.take(this.clock)) return;
    const vx = (Math.random() - 0.5) * 3;
    this.spark(x, y, z, vx, 2 + Math.random() * 3, -4 - Math.random() * 4, 0.12, 0xffd27a, 0.14 + Math.random() * 0.1, GRAVITY);
  }

  /** New guards join: a gold ring at the squad's feet, light streaks and glitter. */
  recruit(x: number, z: number, gained: number): void {
    const big = Math.min(1, gained / 10);
    this.ring(x, 0.08, z, 2.6 + big * 1.6, GOLD, 0.45);
    for (let i = 0; i < 6 + Math.round(big * 8); i++) this.beam(x + (Math.random() - 0.5) * 2.6, z + (Math.random() - 0.5) * 2, GOLD);
    for (let i = 0; i < 14; i++) this.sparkBurst(x + (Math.random() - 0.5) * 2, 0.6, z, 6, 0xfff0a0);
  }

  /** A stronger gun: two rings, a crown of light streaks and a glitter shower in the tier color. */
  upgrade(x: number, z: number, tint: number): void {
    this.ring(x, 0.08, z, 4.6, GOLD, 0.6);
    this.ring(x, 0.1, z, 3, tint, 0.45);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      this.beam(x + Math.cos(a) * 1.8, z + Math.sin(a) * 1.4, i % 2 ? GOLD : tint);
    }
    for (let i = 0; i < 30; i++) this.sparkBurst(x, 1, z, 8, i % 3 ? 0xfff0a0 : tint);
  }

  private beam(x: number, z: number, color: number): void {
    this.spark(x, 0.5, z, 0, 6 + Math.random() * 5, 0, 0.26, color, 0.35 + Math.random() * 0.2, 0, 10);
  }

  private ring(x: number, y: number, z: number, size: number, color: number, life: number): void {
    const i = this.nextRing;
    this.nextRing = (i + 1) % RINGS;
    this.rx[i] = x;
    this.ry[i] = y;
    this.rz[i] = z;
    this.rAge[i] = 0;
    this.rLife[i] = life;
    this.rSize[i] = size;
    this.rColor[i] = color;
  }

  private drawRings(game: Game, dt: number): void {
    const scroll = game.state.paused ? 0 : game.scrollSpeed * dt;
    let drawn = 0;
    this.quat.identity();
    for (let i = 0; i < RINGS; i++) {
      const life = this.rLife[i] ?? 1;
      const age = (this.rAge[i] ?? life) + dt;
      if (age >= life) {
        this.rAge[i] = life;
        continue;
      }
      this.rAge[i] = age;
      this.rz[i] = (this.rz[i] ?? 0) + scroll;
      const k = age / life;
      const grow = 1 - (1 - k) ** 3; // fast out, then easing
      this.pos.set(this.rx[i] ?? 0, this.ry[i] ?? 0, this.rz[i] ?? 0);
      this.scale.setScalar((this.rSize[i] ?? 1) * (0.15 + 0.85 * grow));
      this.m.compose(this.pos, this.quat, this.scale);
      this.rings.setMatrixAt(drawn, this.m);
      this.rings.setColorAt(drawn, this.color.setHex(this.rColor[i] ?? 0xffffff).multiplyScalar((1 - k) ** 1.5));
      drawn++;
    }
    this.rings.count = drawn;
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
  }

  private sparkBurst(x: number, y: number, z: number, speed: number, color: number): void {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.7);
    this.spark(x, y, z, Math.cos(a) * s, speed * (0.2 + Math.random() * 0.6), Math.sin(a) * s, 0.16, color, 0.25 + Math.random() * 0.2, GRAVITY);
  }

  private spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, color: number, life: number, gravity: number, tall = 1): void {
    const i = this.nextSpark;
    this.nextSpark = (i + 1) % SPARKS;
    this.sx[i] = x;
    this.sy[i] = y;
    this.sz[i] = z;
    this.svx[i] = vx;
    this.svy[i] = vy;
    this.svz[i] = vz;
    this.sLife[i] = life;
    this.sMax[i] = life;
    this.sSize[i] = size;
    this.sColor[i] = color;
    this.sGravity[i] = gravity;
    this.sTall[i] = tall;
  }

  private drawSparks(game: Game, dt: number): void {
    const scroll = game.state.paused ? 0 : game.scrollSpeed * dt;
    this.glow.begin();
    for (let i = 0; i < SPARKS; i++) {
      const life = (this.sLife[i] ?? 0) - dt;
      if (life <= 0) continue;
      this.sLife[i] = life;
      this.svy[i] = (this.svy[i] ?? 0) + (this.sGravity[i] ?? 0) * dt;
      this.sx[i] = (this.sx[i] ?? 0) + (this.svx[i] ?? 0) * dt;
      this.sy[i] = Math.max(0.05, (this.sy[i] ?? 0) + (this.svy[i] ?? 0) * dt);
      this.sz[i] = (this.sz[i] ?? 0) + (this.svz[i] ?? 0) * dt + scroll;
      const k = life / (this.sMax[i] ?? 1);
      const size = (this.sSize[i] ?? 0) * (0.5 + 0.5 * k);
      this.glow.add(this.sx[i] ?? 0, this.sy[i] ?? 0, this.sz[i] ?? 0, size, this.sColor[i] ?? 0xffffff, k, size * (this.sTall[i] ?? 1));
    }
    this.glow.end();
  }

  private burst(x: number, y: number, z: number, n: number, colors: readonly number[], speed: number, size: number, life: number): void {
    for (let i = 0; i < n; i++) this.spawn(x, y, z, colors, speed, size, life);
  }

  private spawn(x: number, y: number, z: number, colors: readonly number[], speed: number, size: number, life: number): void {
    const i = this.nextParticle;
    this.nextParticle = (i + 1) % PARTICLES;
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.6);
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = Math.cos(a) * s;
    this.vz[i] = Math.sin(a) * s;
    this.vy[i] = speed * (0.5 + Math.random() * 0.8);
    this.maxLife[i] = life * (0.7 + Math.random() * 0.6);
    this.life[i] = this.maxLife[i] ?? life;
    this.size[i] = size * (0.6 + Math.random() * 0.8);
    this.spin[i] = (Math.random() - 0.5) * 20;
    this.color.setHex(colors[(Math.random() * colors.length) | 0] ?? 0xffffff).toArray(this.rgb, i * 3);
  }

  /** A coin hops up off a kill (PRD 4.5). */
  private coin(x: number, z: number): void {
    const i = this.nextParticle;
    this.spawn(x, 1.2, z, [0xffd23a], 0, 0.22, 0.55);
    this.vx[i] = 0;
    this.vz[i] = 0;
    this.vy[i] = 7;
    this.spin[i] = 12;
    // A gold glint pops with it, so a coin reads even inside a crowd.
    this.spark(x, 1.3, z, 0, 6.5, 0, 0.55, 0xffe066, 0.3, GRAVITY);
  }

  private drawParticles(game: Game, dt: number): void {
    const scroll = game.state.paused ? 0 : game.scrollSpeed * dt;
    let drawn = 0;
    for (let i = 0; i < PARTICLES; i++) {
      const life = (this.life[i] ?? 0) - dt;
      if (life <= 0) continue;
      this.life[i] = life;
      let vy = (this.vy[i] ?? 0) + GRAVITY * dt;
      let y = (this.py[i] ?? 0) + vy * dt;
      if (y < 0.05) {
        y = 0.05;
        vy *= -0.3;
        this.vx[i] = (this.vx[i] ?? 0) * 0.6;
        this.vz[i] = (this.vz[i] ?? 0) * 0.6;
      }
      this.vy[i] = vy;
      this.py[i] = y;
      this.px[i] = (this.px[i] ?? 0) + (this.vx[i] ?? 0) * dt;
      this.pz[i] = (this.pz[i] ?? 0) + (this.vz[i] ?? 0) * dt + scroll;
      const k = life / (this.maxLife[i] ?? 1);
      const spin = (this.spin[i] ?? 0) * life;
      this.euler.set(spin, spin * 0.7, 0);
      this.quat.setFromEuler(this.euler);
      this.scale.setScalar((this.size[i] ?? 0.1) * Math.min(1, k * 2.5));
      this.pos.set(this.px[i] ?? 0, y, this.pz[i] ?? 0);
      this.m.compose(this.pos, this.quat, this.scale);
      this.particles.setMatrixAt(drawn, this.m);
      this.particles.setColorAt(drawn, this.color.fromArray(this.rgb, i * 3));
      drawn++;
    }
    this.particles.count = drawn;
    this.particles.instanceMatrix.needsUpdate = true;
    if (this.particles.instanceColor) this.particles.instanceColor.needsUpdate = true;
  }

  private spawnNumber(x: number, z: number, damage: number, height = 2.0): void {
    if (damage < 0.5) return;
    // Hits on the same big target within a moment add up into one number instead of stacking.
    for (let k = 0; k < NUMBERS; k++) {
      if ((this.nAge[k] ?? NUMBER_LIFE) > 0.18) continue;
      if (((this.nx[k] ?? 0) - x) ** 2 + ((this.nz[k] ?? 0) - z) ** 2 > 1.4) continue;
      this.setNumber(k, (this.nValue[k] ?? 0) + damage);
      return;
    }
    const n = this.nextNumber;
    this.nextNumber = (n + 1) % NUMBERS;
    this.setNumber(n, damage);
    this.nx[n] = x + (Math.random() - 0.5) * 0.6;
    this.ny[n] = height + Math.random() * 0.4;
    this.nz[n] = z;
    this.nDrift[n] = (Math.random() - 0.5) * 1.6;
    this.nAge[n] = 0;
  }

  private setNumber(n: number, value: number): void {
    const len = writeDigits(value, this.scratchDigits);
    for (let d = 0; d < len; d++) this.nDigits[n * DIGITS + d] = this.scratchDigits[d] ?? 0;
    this.nLen[n] = len;
    this.nValue[n] = value;
    this.nBig[n] = value >= 150 ? 2 : value >= 50 ? 1 : 0;
  }

  private drawNumbers(dt: number): void {
    let drawn = 0;
    this.quat.identity();
    for (let n = 0; n < NUMBERS; n++) {
      const age = (this.nAge[n] ?? NUMBER_LIFE) + dt;
      if (age >= NUMBER_LIFE) {
        this.nAge[n] = NUMBER_LIFE;
        continue;
      }
      this.nAge[n] = age;
      const k = age / NUMBER_LIFE;
      // Punch in past full size, settle, then shrink a little while fading.
      const pop = k < 0.1 ? 0.35 + (k / 0.1) * 1.15 : k < 0.22 ? 1.5 - ((k - 0.1) / 0.12) * 0.5 : 1 - (k - 0.22) * 0.25;
      const tier = this.nBig[n] ?? 0;
      // Far hits (most kills happen 15–20 m out) get bigger so they still read on a phone.
      const dx = (this.nx[n] ?? 0) - this.camPos.x;
      const dz = (this.nz[n] ?? 0) - this.camPos.z;
      const far = Math.min(Math.max(Math.sqrt(dx * dx + dz * dz) / 16, 1), 2.1);
      const s = pop * far * NUMBER_SCALES[tier as 0 | 1 | 2];
      const alpha = k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35;
      const len = this.nLen[n] ?? 1;
      const y = (this.ny[n] ?? 0) + 1.1 * (1 - (1 - k) * (1 - k));
      const x = (this.nx[n] ?? 0) + (this.nDrift[n] ?? 0) * age;
      this.color.setHex(NUMBER_TINTS[tier as 0 | 1 | 2]);
      for (let d = 0; d < len; d++) {
        const offset = (d - (len - 1) / 2) * 0.43 * s;
        this.pos.set(x, y, this.nz[n] ?? 0).addScaledVector(this.right, offset);
        this.scale.setScalar(s);
        this.m.compose(this.pos, this.quat, this.scale);
        this.numbers.setMatrixAt(drawn, this.m);
        this.numbers.setColorAt(drawn, this.color);
        this.digitAttr.setX(drawn, this.nDigits[n * DIGITS + d] ?? 0);
        this.alphaAttr.setX(drawn, alpha);
        drawn++;
      }
    }
    this.numbers.count = drawn;
    this.numbers.instanceMatrix.needsUpdate = true;
    if (this.numbers.instanceColor) this.numbers.instanceColor.needsUpdate = true;
    this.digitAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }
}

/** Camera-facing digit quads sampling a 0–9 atlas drawn on a canvas. */
function createDigitMaterial(): THREE.ShaderMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = DIGIT_W * 10;
  canvas.height = DIGIT_H;
  const ctx = canvas.getContext('2d');
  const map = new THREE.CanvasTexture(canvas);
  const draw = (): void => {
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `400 104px ${GAME_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // White with a slightly darker lower half, so the instance tint still reads as a two-tone sticker.
    const fill = ctx.createLinearGradient(0, DIGIT_H * 0.25, 0, DIGIT_H * 0.8);
    fill.addColorStop(0.5, '#ffffff');
    fill.addColorStop(0.52, '#e4dccf');
    for (let d = 0; d < 10; d++) {
      stickerText(ctx, String(d), DIGIT_W * (d + 0.5), DIGIT_H / 2 - 2, { fill, outline: 18, shadow: 8 });
    }
    map.needsUpdate = true;
  };
  draw();
  // The display font may still be loading on the first frame: repaint once it is in.
  void document.fonts?.load(`400 104px ${GAME_FONT}`, '0123456789').then(draw, () => undefined);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aDigit;
      attribute float aAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec4 center = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float s = length(instanceMatrix[0].xyz);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 p = center.xyz + (right * position.x + up * position.y) * s;
        vUv = vec2((aDigit + uv.x) / 10.0, uv.y);
        vAlpha = aAlpha;
        vColor = instanceColor;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vUv;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec4 t = texture2D(map, vUv);
        gl_FragColor = vec4(t.rgb * vColor, t.a * vAlpha);
        #include <colorspace_fragment>
      }`,
  });
}

/** Soft-edged glowing ring (bright rim, faint fill) for shockwaves; tinted and faded per instance. */
function createRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        vColor = instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float rim = smoothstep(0.62, 0.9, r) * (1.0 - smoothstep(0.9, 1.0, r));
        float fill = (1.0 - smoothstep(0.0, 0.9, r)) * 0.18;
        gl_FragColor = vec4(vColor * (rim + fill), 1.0);
      }`,
  });
}
