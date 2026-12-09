import * as THREE from 'three';
import { GameEvent } from '../core/EventQueue';
import type { Game } from '../core/Game';
import type { BarrelKind } from '../data';
import { RateLimiter, writeDigits } from '../logic/feel';
import { PALETTE } from './palette';

const PARTICLES = 600;
const GRAVITY = -16;
const NUMBERS = 48;
const DIGITS = 4;
const NUMBER_LIFE = 0.6;
const DIGIT_W = 64;
const DIGIT_H = 96;

const BARREL_COLORS: Record<BarrelKind, readonly number[]> = {
  barrel: [PALETTE.drum, PALETTE.drumBand, 0xffb347],
  stack: [PALETTE.wood, PALETTE.woodLight, PALETTE.sack],
  barricade: [PALETTE.sandbag, PALETTE.sackDark, PALETTE.bamboo],
};
const ZOMBIE_COLORS = [PALETTE.zombieSkin, PALETTE.zombieShirt, PALETTE.zombiePants];
const OGRE_COLORS = [PALETTE.ogreSkin, PALETTE.ogreMoss, PALETTE.ogreBelly, 0xffd23a];
const DUST = [0xcbb99f, 0xa89780, 0xe0d2bb];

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

  // Damage numbers: each uses up to DIGITS digit quads.
  private readonly nx = new Float32Array(NUMBERS);
  private readonly ny = new Float32Array(NUMBERS);
  private readonly nz = new Float32Array(NUMBERS);
  private readonly nAge = new Float32Array(NUMBERS).fill(NUMBER_LIFE);
  private readonly nLen = new Uint8Array(NUMBERS);
  private readonly nDigits = new Uint8Array(NUMBERS * DIGITS);
  private readonly nBig = new Uint8Array(NUMBERS);
  private nextNumber = 0;
  private readonly numbers: THREE.InstancedMesh;
  private readonly digitAttr: THREE.InstancedBufferAttribute;
  private readonly alphaAttr: THREE.InstancedBufferAttribute;
  private readonly numberBudget = new RateLimiter(40, 6);
  private readonly scratchDigits = new Uint8Array(DIGITS);
  /** Boss hits pile up on one spot, so they are summed and shown a few times per second. */
  private bossDamage = 0;
  private bossTimer = 0;

  private readonly m = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly right = new THREE.Vector3();
  private clock = 0;

  constructor() {
    this.root.name = 'effects';
    this.particles = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      PARTICLES,
    );
    this.particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particles.setColorAt(0, this.color.set(0xffffff));
    this.particles.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    this.particles.frustumCulled = false;
    this.particles.count = 0;
    this.root.add(this.particles);

    const geo = new THREE.PlaneGeometry(0.42, 0.63);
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
    this.drawParticles(game, dt);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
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
          break;
        }
        case GameEvent.ZombieKilled:
          this.burst(x, 0.9, z, 4, ZOMBIE_COLORS, 3, 0.12, 0.5);
          this.coin(x, z);
          break;
        case GameEvent.ZombieContact:
          this.burst(x, 0.8, z, 6, [PALETTE.tierTeal, PALETTE.straw], 3.5, 0.1, 0.45);
          break;
        case GameEvent.GatePassed: {
          const colors = a < 0 ? [PALETTE.gateRed, PALETTE.gateRedDark, 0xffffff] : [PALETTE.gateBlue, PALETTE.gateBlueDark, 0xffffff];
          for (let i = 0; i < 30; i++) {
            this.spawn(x + (Math.random() - 0.5) * 4, 0.4 + Math.random() * 2, z, colors, 5, 0.16, 0.7);
          }
          break;
        }
        case GameEvent.BarrelDestroyed: {
          const kind = game.barrels.list[a]?.kind ?? 'barrel';
          this.burst(x, 0.8, z, 26, BARREL_COLORS[kind], 7, 0.22, 0.9);
          this.burst(x, 1, z, 8, [0xffd23a, 0xffffff], 4, 0.1, 0.5);
          break;
        }
        case GameEvent.BarrelCrashed:
          this.burst(x, 0.3, z, 12, DUST, 3, 0.2, 0.6);
          break;
        case GameEvent.RewardGiven:
          this.burst(x, 2.2, z, 10, [0xffd23a, 0xfff2b0], 3, 0.1, 0.6);
          break;
        case GameEvent.BossAttack:
          this.burst(x, 0.2, z + 1.8, 18, DUST, 5, 0.25, 0.7);
          break;
        case GameEvent.BossKilled:
          this.burst(x, 2.5, z, 70, OGRE_COLORS, 9, 0.3, 1.4);
          break;
      }
    }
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

  private spawnNumber(x: number, z: number, damage: number, height = 1.6): void {
    if (damage < 0.5) return;
    const n = this.nextNumber;
    this.nextNumber = (n + 1) % NUMBERS;
    const len = writeDigits(damage, this.scratchDigits);
    for (let d = 0; d < len; d++) this.nDigits[n * DIGITS + d] = this.scratchDigits[d] ?? 0;
    this.nLen[n] = len;
    this.nx[n] = x + (Math.random() - 0.5) * 0.6;
    this.ny[n] = height + Math.random() * 0.4;
    this.nz[n] = z;
    this.nAge[n] = 0;
    this.nBig[n] = damage >= 50 ? 1 : 0;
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
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - (k - 0.15) * 0.3;
      const s = pop * (this.nBig[n] ? 1.35 : 1);
      const alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      const len = this.nLen[n] ?? 1;
      const y = (this.ny[n] ?? 0) + 1.3 * (1 - (1 - k) * (1 - k));
      this.color.setHex(this.nBig[n] ? 0xffd23a : 0xffffff);
      for (let d = 0; d < len; d++) {
        const offset = (d - (len - 1) / 2) * 0.32 * s;
        this.pos.set(this.nx[n] ?? 0, y, this.nz[n] ?? 0).addScaledVector(this.right, offset);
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
  if (ctx) {
    ctx.font = '900 80px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#1b1420';
    ctx.fillStyle = '#ffffff';
    for (let d = 0; d < 10; d++) {
      ctx.strokeText(String(d), DIGIT_W * (d + 0.5), DIGIT_H / 2 + 4);
      ctx.fillText(String(d), DIGIT_W * (d + 0.5), DIGIT_H / 2 + 4);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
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
