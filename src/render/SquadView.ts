import * as THREE from 'three';
import { uploadInstances } from './instancing';
import type { WorldState } from '../core/Game';
import { visibleSoldierCount, type FormationSlot } from '../logic/formation';
import { blob, boxAt, flat, lathe, limb, merge, paint } from './geometry';
import { MOTIF_NONE, MOTIF_PARANG, motif, withBatik, withLurik } from './batik';
import { GlowSprites } from './GlowSprites';
import { PALETTE } from './palette';
import { addOutline, outlineAll, toonMaterial } from './toon';

const POP_TIME = 0.28;
const DIE_TIME = 0.45;
const BOB_HEIGHT = 0.06;
const STRIDE_SPEED = 11;
const STRIDE_ANGLE = 0.55;
const HIP_Y = 0.86;
const HIP_X = 0.1;
/** A shot kicks the guard back for this long (s). */
const RECOIL_TIME = 0.07;
/** New guards (and everyone on a weapon upgrade) glow gold for this long (s). */
const GLOW_TIME = 0.55;
/** New guards hop in: how high (m) and for how long (s). */
const HOP_HEIGHT = 0.55;
const HOP_TIME = 0.42;

/** Whatever spits muzzle sparks (the Effects layer). */
export interface MuzzleSparks {
  muzzle(x: number, y: number, z: number): void;
}

/** Ink outline thickness around a guard (m). */
const OUTLINE = 0.042;
/** Gun muzzle in body space (the flash and tracers start here). */
export const MUZZLE = { x: 0.07, y: 1.3, z: -0.86 };

const enum Phase {
  Dead = 0,
  Alive = 1,
  Dying = 2,
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/**
 * Javanese village guards: lurik sorjan tinted by weapon tier, batik blangkon
 * and hip cloth, keris, rifle, and swinging legs in komprang trousers. Four InstancedMeshes (+ muzzle
 * flashes) whatever the squad size. New soldiers pop in; lost ones tip over
 * and are left behind. Purely visual: reads WorldState, never writes it.
 */
export class SquadView {
  readonly root = new THREE.Group();
  /** Sorjan color = weapon tier (PRD 4.1). */
  readonly uniformMaterial: THREE.MeshToonMaterial;
  private readonly glow: GlowSprites;

  private readonly uniform: THREE.InstancedMesh;
  private readonly details: THREE.InstancedMesh;
  private readonly legs: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh;
  /** Invisible low-poly stand-in that casts the sun shadow for each soldier (cheap shadow pass). */
  private readonly shadowCaster: THREE.InstancedMesh;
  private readonly flashes: THREE.InstancedMesh;

  private readonly phase: Uint8Array;
  private readonly timer: Float32Array;
  /** World X/Z where a dying soldier fell (it then scrolls away with the road). */
  private readonly fallX: Float32Array;
  private readonly fallZ: Float32Array;
  /** Seconds since a guard started glowing (≥ GLOW_TIME = not glowing). */
  private readonly glowT: Float32Array;
  /** Smoothed sideways lean from the squad's sliding speed. */
  private lean = 0;
  private lastX = Number.NaN;
  private readonly tint = new THREE.Color();

  private readonly m = new THREE.Matrix4();
  private readonly legM = new THREE.Matrix4();
  private readonly hip = new THREE.Matrix4();
  private readonly swing = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();

  constructor(private readonly maxVisible: number) {
    this.root.name = 'squad';
    this.uniformMaterial = withLurik(toonMaterial({ color: PALETTE.tierTeal }));
    const painted = withBatik(toonMaterial({ vertexColors: true }), PALETTE.batikCream);
    this.glow = new GlowSprites(maxVisible);
    this.root.add(this.glow.mesh);

    this.uniform = this.createInstanced(createUniformGeometry(), this.uniformMaterial, maxVisible, true);
    this.details = this.createInstanced(createDetailGeometry(), painted, maxVisible, true);
    this.legs = this.createInstanced(createLegGeometry(), painted, maxVisible * 2, false);
    this.uniform.castShadow = false;
    this.details.castShadow = false;
    for (const mesh of [this.uniform, this.details, this.legs]) addOutline(mesh, OUTLINE);
    this.shadowCaster = this.createInstanced(
      createShadowProxyGeometry(),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
      maxVisible,
      true,
    );
    const shadowGeo = new THREE.CircleGeometry(0.38, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadows = this.createInstanced(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: 0x1b0e14, transparent: true, opacity: 0.24, depthWrite: false }), // ink-tinted, grounds the cartoon guards
      maxVisible,
      false,
    );
    // Muzzle flash: a bright cone pointing forward (PRD 6), additive, one draw call.
    const flashGeo = new THREE.ConeGeometry(0.17, 0.62, 6, 1);
    flashGeo.rotateX(-Math.PI / 2);
    flashGeo.translate(0, 0, -0.31);
    this.flashes = this.createInstanced(
      flashGeo,
      new THREE.MeshBasicMaterial({ color: 0xfff27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      maxVisible,
      false,
    );

    this.phase = new Uint8Array(maxVisible);
    this.timer = new Float32Array(maxVisible);
    this.fallX = new Float32Array(maxVisible);
    this.fallZ = new Float32Array(maxVisible);
    this.glowT = new Float32Array(maxVisible).fill(GLOW_TIME);
    for (const mesh of [this.uniform, this.details, this.legs]) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3).fill(1), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
  }

  /** Every guard flashes gold (a weapon upgrade). */
  celebrate(): void {
    this.glowT.fill(0);
  }

  /**
   * @param squadX interpolated squad center X
   * @param scrollSpeed road speed: legs stride only while the road moves
   * @param dt real frame time (animations are cosmetic, so they run on render time)
   * @param cooldowns per-soldier fire cooldowns (read-only): a fresh shot kicks the guard back
   * @param interval seconds between shots
   */
  update(
    state: WorldState,
    formation: readonly FormationSlot[],
    squadX: number,
    scrollSpeed: number,
    dt: number,
    cooldowns: Float32Array,
    interval: number,
    firing: boolean,
  ): void {
    const visible = visibleSoldierCount(state.squadCount, this.maxVisible);
    const scroll = state.paused ? 0 : scrollSpeed * dt;
    const running = scrollSpeed > 0 ? 1 : 0;
    let highest = -1;

    // Lean into a slide: the faster the squad moves sideways, the harder it banks.
    const vx = dt > 0 && Number.isFinite(this.lastX) ? (squadX - this.lastX) / dt : 0;
    this.lastX = squadX;
    const target = Math.max(-1, Math.min(1, vx / 9));
    this.lean += (target - this.lean) * Math.min(1, dt * 10);

    for (let i = 0; i < this.maxVisible; i++) {
      const slot = formation[i];
      if (!slot) continue;
      let phase = this.phase[i] as Phase;

      if (i < visible && phase !== Phase.Alive) {
        phase = Phase.Alive;
        this.timer[i] = 0;
        this.glowT[i] = 0;
      } else if (i >= visible && phase === Phase.Alive) {
        phase = Phase.Dying;
        this.timer[i] = 0;
        this.fallX[i] = squadX + slot.x;
        this.fallZ[i] = slot.z;
      }
      this.phase[i] = phase;
      if (phase === Phase.Dead) continue;

      const t = (this.timer[i] ?? 0) + dt;
      this.timer[i] = t;
      let stride = 0;

      if (phase === Phase.Alive) {
        const s = easeOutBack(Math.min(t / POP_TIME, 1));
        const cycle = state.time * STRIDE_SPEED + i * 1.7;
        stride = Math.sin(cycle) * STRIDE_ANGLE * running;
        const bob = Math.abs(Math.cos(cycle)) * BOB_HEIGHT * running;
        const hop = t < HOP_TIME ? Math.sin((t / HOP_TIME) * Math.PI) * HOP_HEIGHT : 0;
        const cd = cooldowns[i] ?? 0;
        const recoil = firing && cd > interval - RECOIL_TIME ? 1 - (interval - cd) / RECOIL_TIME : 0;
        this.pos.set(squadX + slot.x, bob + hop, slot.z + recoil * 0.08);
        this.euler.set(-0.1 * running + recoil * 0.09, -this.lean * 0.18, Math.sin(cycle) * 0.04 * running - this.lean * 0.2);
        this.scale.setScalar(s);
      } else {
        const k = Math.min(t / DIE_TIME, 1);
        this.fallZ[i] = (this.fallZ[i] ?? 0) + scroll;
        this.pos.set(this.fallX[i] ?? 0, -0.6 * k * k, this.fallZ[i] ?? 0);
        this.euler.set(1.4 * easeOutCubic(k), 0, 0); // tip over backwards
        this.scale.setScalar(1 - 0.6 * k);
        if (k >= 1) {
          this.phase[i] = Phase.Dead;
          this.writeHidden(i);
          continue;
        }
      }

      this.quat.setFromEuler(this.euler);
      this.m.compose(this.pos, this.quat, this.scale);
      this.uniform.setMatrixAt(i, this.m);
      this.details.setMatrixAt(i, this.m);
      this.shadowCaster.setMatrixAt(i, this.m);
      this.writeLeg(i * 2, -HIP_X, stride);
      this.writeLeg(i * 2 + 1, HIP_X, -stride);
      // Gold glow fading out (multiplies the toon color, so > 1 lights the guard up).
      const g = (this.glowT[i] ?? GLOW_TIME) + dt;
      this.glowT[i] = g;
      const e = g < GLOW_TIME ? (1 - g / GLOW_TIME) ** 2 : 0;
      this.tint.setRGB(1 + 1.6 * e, 1 + 1.25 * e, 1 + 0.3 * e);
      this.uniform.setColorAt(i, this.tint);
      this.details.setColorAt(i, this.tint);
      this.legs.setColorAt(i * 2, this.tint);
      this.legs.setColorAt(i * 2 + 1, this.tint);
      // Contact shadow stays flat on the road and fades out by shrinking.
      this.pos.y = 0.015;
      this.quat.identity();
      this.m.compose(this.pos, this.quat, this.scale);
      this.shadows.setMatrixAt(i, this.m);
      highest = i;
    }

    const count = highest + 1;
    for (const mesh of [this.uniform, this.details, this.shadows, this.shadowCaster]) {
      mesh.count = count;
      uploadInstances(mesh.instanceMatrix, count);
    }
    this.legs.count = count * 2;
    uploadInstances(this.legs.instanceMatrix, count * 2);
    uploadInstances(this.uniform.instanceColor, count);
    uploadInstances(this.details.instanceColor, count);
    uploadInstances(this.legs.instanceColor, count * 2);
  }

  /**
   * Shows a flash on soldiers that fired within the last ~50 ms: right after a
   * shot their cooldown is close to the full `interval` (read-only).
   */
  updateFlashes(
    state: WorldState,
    formation: readonly FormationSlot[],
    cooldowns: Float32Array,
    interval: number,
    squadX: number,
    live: boolean,
    sparks: MuzzleSparks | null = null,
  ): void {
    const visible = live ? visibleSoldierCount(state.squadCount, this.maxVisible) : 0;
    const window = Math.min(0.05, interval * 0.45);
    let drawn = 0;
    this.glow.begin();
    for (let i = 0; i < visible; i++) {
      const slot = formation[i];
      if (!slot || (cooldowns[i] ?? 0) < interval - window) continue;
      const s = 0.8 + ((i * 7 + Math.floor(state.time * 60)) % 5) * 0.12;
      this.pos.set(squadX + slot.x + MUZZLE.x, MUZZLE.y, slot.z + MUZZLE.z);
      this.euler.set(0, 0, state.time * 50 + i);
      this.quat.setFromEuler(this.euler);
      this.scale.set(s, s, s);
      this.m.compose(this.pos, this.quat, this.scale);
      this.flashes.setMatrixAt(drawn++, this.m);
      this.glow.add(this.pos.x, this.pos.y, this.pos.z - 0.2, 1.3 * s, 0xffd21a, 1); // the laser's yellow
      sparks?.muzzle(this.pos.x, this.pos.y, this.pos.z - 0.3);
    }
    this.glow.end();
    this.flashes.count = drawn;
    uploadInstances(this.flashes.instanceMatrix, drawn);
  }

  /** Leg instance = body matrix (in `m`) × hip offset × swing around X. */
  private writeLeg(index: number, hipX: number, angle: number): void {
    this.hip.makeTranslation(hipX, HIP_Y, 0);
    this.swing.makeRotationX(angle);
    this.legM.multiplyMatrices(this.m, this.hip).multiply(this.swing);
    this.legs.setMatrixAt(index, this.legM);
  }

  private writeHidden(i: number): void {
    this.m.makeScale(0, 0, 0);
    this.uniform.setMatrixAt(i, this.m);
    this.details.setMatrixAt(i, this.m);
    this.shadows.setMatrixAt(i, this.m);
    this.shadowCaster.setMatrixAt(i, this.m);
    this.legs.setMatrixAt(i * 2, this.m);
    this.legs.setMatrixAt(i * 2 + 1, this.m);
  }

  private createInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number, castShadow: boolean): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // instances move; the base bounding sphere is meaningless
    mesh.castShadow = castShadow;
    mesh.count = 0;
    this.root.add(mesh);
    return mesh;
  }
}

/**
 * Baju sorjan (the Javanese shirt with a slanted front), tinted by the tier
 * color and striped like lurik by the material: body and both sleeves of the
 * aiming arms. Realistic proportions (~1.8 m).
 */
function createUniformGeometry(): THREE.BufferGeometry {
  const body = lathe(
    [[0, 0.86], [0.24, 0.86], [0.22, 0.98], [0.2, 1.08], [0.22, 1.25], [0.24, 1.36], [0.2, 1.43], [0.08, 1.46], [0, 1.46]],
    10,
  );
  // Sleeves to the wrist: right hand on the grip, left hand forward under the barrel.
  const sleeves = [
    limb(v(0.2, 1.38, 0.02), v(0.13, 1.27, -0.2), 0.058),
    limb(v(-0.2, 1.38, 0.02), v(-0.06, 1.27, -0.3), 0.058),
    limb(v(-0.06, 1.27, -0.3), v(0.02, 1.27, -0.44), 0.05),
  ];
  return merge([body, ...sleeves].map(flat));
}

/**
 * One standing guard as a plain Group (menu portraits): lurik sorjan in `tierColor`,
 * batik details and both legs. Not instanced; build it once.
 */
export function createGuardModel(tierColor: number, outline = OUTLINE): THREE.Group {
  const group = new THREE.Group();
  const cloth = withLurik(toonMaterial({ color: tierColor }));
  const painted = withBatik(toonMaterial({ vertexColors: true }), PALETTE.batikCream);
  group.add(new THREE.Mesh(createUniformGeometry(), cloth), new THREE.Mesh(createDetailGeometry(), painted));
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(createLegGeometry(), painted);
    leg.position.set(side * HIP_X, HIP_Y, 0);
    group.add(leg);
  }
  outlineAll(group, outline, false);
  return group;
}

/**
 * Rough silhouette (body with legs, head in blangkon, rifle) that only casts
 * the shadow: ~70 triangles instead of the full ~1200-triangle guard.
 */
function createShadowProxyGeometry(): THREE.BufferGeometry {
  return merge(
    [
      limb(v(0, 0.12, 0), v(0, 1.4, 0), 0.2, 5),
      blob(0.13, 0.15, 0.13, 0, 1.58, 0, 5),
      boxAt(0.08, 0.1, 0.9, 0.08, 1.3, -0.4),
    ].map(flat),
  );
}

/** Painted part without a cloth motif. */
const plain = (g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => motif(paint(g, hex), MOTIF_NONE);
/** Painted part in batik parang (soga brown base, cream motif from the material). */
const batik = (g: THREE.BufferGeometry): THREE.BufferGeometry => motif(paint(g, PALETTE.batikSoga), MOTIF_PARANG);

/**
 * Head in a batik blangkon, sorjan collar and slanted front, stagen sash with
 * a gold timang buckle, kain samping (batik hip cloth), a keris tucked in at
 * the back, hands and rifle, colored per vertex so they share one draw call.
 * Pose: rifle shouldered, both hands on it, pointing down the road (−Z).
 */
function createDetailGeometry(): THREE.BufferGeometry {
  const parts = [
    plain(blob(0.11, 0.125, 0.115, 0, 1.56, -0.02, 8), PALETTE.skin),
    plain(boxAt(0.08, 0.08, 0.09, 0, 1.47, 0), PALETTE.skin), // neck
    // Blangkon: a close-fitting batik cap with the mondolan knob at the back.
    batik(lathe([[0.122, 1.56], [0.126, 1.6], [0.118, 1.64], [0.08, 1.67], [0, 1.68]], 9)),
    batik(blob(0.075, 0.07, 0.06, 0, 1.56, 0.12, 6)), // mondolan
    // Sorjan: standing collar and the slanted front edge with small buttons.
    plain(lathe([[0.07, 1.43], [0.075, 1.48], [0.065, 1.5]], 8), PALETTE.sash),
    plain(boxAt(0.035, 0.42, 0.02, 0.06, 1.2, -0.215), PALETTE.sash),
    // Kain samping: batik wrapped over the hips, a pleated fold (wiru) down the front.
    batik(lathe([[0.3, 0.6], [0.27, 0.72], [0.245, 0.86], [0.235, 0.94]], 10)),
    batik(boxAt(0.1, 0.32, 0.02, -0.05, 0.76, -0.27)),
    // Stagen sash and timang buckle.
    plain(lathe([[0.24, 0.92], [0.247, 0.97], [0.235, 1.01]], 10), PALETTE.sash),
    plain(boxAt(0.09, 0.06, 0.03, 0, 0.965, -0.245), PALETTE.timang),
    // Keris tucked into the sash at the back, hilt up to the right.
    plain(blob(0.1, 0.028, 0.03, 0.07, 1.02, 0.255, 6), PALETTE.kerisWood), // warangka: boat-shaped sheath top
    plain(limb(v(0.06, 1.0, 0.255), v(0.12, 0.66, 0.29), 0.02, 4), PALETTE.kerisWood), // gandar
    plain(boxAt(0.035, 0.018, 0.035, 0.05, 1.055, 0.25), PALETTE.timang), // mendak ring
    plain(limb(v(0.05, 1.06, 0.25), v(0.035, 1.13, 0.235), 0.02, 4), PALETTE.sash), // hulu, leaning forward
    // Hands.
    plain(blob(0.045, 0.045, 0.05, 0.11, 1.26, -0.24, 5), PALETTE.skin),
    plain(blob(0.045, 0.045, 0.05, 0.04, 1.26, -0.5, 5), PALETTE.skin),
    // Rifle: stock at the shoulder, body, barrel.
    plain(boxAt(0.06, 0.1, 0.24, 0.1, 1.3, -0.04), PALETTE.wood),
    plain(boxAt(0.07, 0.09, 0.42, 0.08, 1.31, -0.36), PALETTE.gunMetal),
    plain(boxAt(0.03, 0.03, 0.28, 0.07, 1.31, -0.71), PALETTE.gunMetal),
    plain(boxAt(0.04, 0.1, 0.06, 0.08, 1.22, -0.3), PALETTE.gunMetal), // magazine
  ];
  return merge(parts.map(flat));
}

/** One leg hanging from the hip at the origin: loose black komprang trousers and a selop sandal. */
function createLegGeometry(): THREE.BufferGeometry {
  return merge(
    [
      plain(limb(v(0, -0.02, 0), v(0, -0.74, 0.01), 0.08, 6), PALETTE.trousers),
      plain(blob(0.065, 0.03, 0.12, 0, -0.82, -0.04, 5), PALETTE.sandal),
    ].map(flat),
  );
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
