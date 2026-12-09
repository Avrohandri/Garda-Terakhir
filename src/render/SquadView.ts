import * as THREE from 'three';
import type { WorldState } from '../core/Game';
import { visibleSoldierCount, type FormationSlot } from '../logic/formation';
import { blob, boxAt, flat, lathe, limb, merge, paint } from './geometry';
import { GlowSprites } from './GlowSprites';
import { PALETTE } from './palette';

const POP_TIME = 0.28;
const DIE_TIME = 0.45;
const BOB_HEIGHT = 0.06;
const STRIDE_SPEED = 11;
const STRIDE_ANGLE = 0.55;
const HIP_Y = 0.86;
const HIP_X = 0.1;
/** Gun muzzle in body space (the flash and tracers start here). */
export const MUZZLE = { x: 0.07, y: 1.3, z: -0.86 };

const enum Phase {
  Dead = 0,
  Alive = 1,
  Dying = 2,
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/**
 * Village guards: tunic + conical hat tinted by weapon tier, painted details
 * (face, arms, gun, bedroll), and swinging legs. Four InstancedMeshes (+ muzzle
 * flashes) whatever the squad size. New soldiers pop in; lost ones tip over
 * and are left behind. Purely visual: reads WorldState, never writes it.
 */
export class SquadView {
  readonly root = new THREE.Group();
  /** Tunic and hat color = weapon tier (PRD 4.1). */
  readonly uniformMaterial: THREE.MeshStandardMaterial;
  private readonly glow: GlowSprites;

  private readonly uniform: THREE.InstancedMesh;
  private readonly details: THREE.InstancedMesh;
  private readonly legs: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh;
  private readonly flashes: THREE.InstancedMesh;

  private readonly phase: Uint8Array;
  private readonly timer: Float32Array;
  /** World X/Z where a dying soldier fell (it then scrolls away with the road). */
  private readonly fallX: Float32Array;
  private readonly fallZ: Float32Array;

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
    this.uniformMaterial = new THREE.MeshStandardMaterial({ color: PALETTE.tierTeal, roughness: 0.72 });
    const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.05 });
    this.glow = new GlowSprites(maxVisible);
    this.root.add(this.glow.mesh);

    this.uniform = this.createInstanced(createUniformGeometry(), this.uniformMaterial, maxVisible, true);
    this.details = this.createInstanced(createDetailGeometry(), painted, maxVisible, true);
    this.legs = this.createInstanced(createLegGeometry(), painted, maxVisible * 2, true);
    const shadowGeo = new THREE.CircleGeometry(0.34, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadows = this.createInstanced(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false }),
      maxVisible,
      false,
    );
    // Muzzle flash: a bright cone pointing forward (PRD 6), additive, one draw call.
    const flashGeo = new THREE.ConeGeometry(0.17, 0.62, 6, 1);
    flashGeo.rotateX(-Math.PI / 2);
    flashGeo.translate(0, 0, -0.31);
    this.flashes = this.createInstanced(
      flashGeo,
      new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      maxVisible,
      false,
    );

    this.phase = new Uint8Array(maxVisible);
    this.timer = new Float32Array(maxVisible);
    this.fallX = new Float32Array(maxVisible);
    this.fallZ = new Float32Array(maxVisible);
  }

  /**
   * @param squadX interpolated squad center X
   * @param scrollSpeed road speed: legs stride only while the road moves
   * @param dt real frame time (animations are cosmetic, so they run on render time)
   */
  update(state: WorldState, formation: readonly FormationSlot[], squadX: number, scrollSpeed: number, dt: number): void {
    const visible = visibleSoldierCount(state.squadCount, this.maxVisible);
    const scroll = state.paused ? 0 : scrollSpeed * dt;
    const running = scrollSpeed > 0 ? 1 : 0;
    let highest = -1;

    for (let i = 0; i < this.maxVisible; i++) {
      const slot = formation[i];
      if (!slot) continue;
      let phase = this.phase[i] as Phase;

      if (i < visible && phase !== Phase.Alive) {
        phase = Phase.Alive;
        this.timer[i] = 0;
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
        this.pos.set(squadX + slot.x, bob, slot.z);
        this.euler.set(-0.1 * running, 0, Math.sin(cycle) * 0.04 * running);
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
      this.writeLeg(i * 2, -HIP_X, stride);
      this.writeLeg(i * 2 + 1, HIP_X, -stride);
      // Contact shadow stays flat on the road and fades out by shrinking.
      this.pos.y = 0.015;
      this.quat.identity();
      this.m.compose(this.pos, this.quat, this.scale);
      this.shadows.setMatrixAt(i, this.m);
      highest = i;
    }

    const count = highest + 1;
    for (const mesh of [this.uniform, this.details, this.shadows]) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.legs.count = count * 2;
    this.legs.instanceMatrix.needsUpdate = true;
  }

  /**
   * Shows a flash on soldiers that fired within the last ~50 ms: right after a
   * shot their cooldown is close to the full `interval` (read-only).
   */
  updateFlashes(state: WorldState, formation: readonly FormationSlot[], cooldowns: Float32Array, interval: number, squadX: number, live: boolean): void {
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
      this.glow.add(this.pos.x, this.pos.y, this.pos.z - 0.2, 1.1 * s, 0xffb347, 0.9);
    }
    this.glow.end();
    this.flashes.count = drawn;
    this.flashes.instanceMatrix.needsUpdate = true;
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

/** Realistic proportions (~1.8 m): tunic and conical caping are tinted by the tier color. */
function createUniformGeometry(): THREE.BufferGeometry {
  const tunic = lathe(
    [[0, 0.78], [0.25, 0.78], [0.23, 0.9], [0.2, 1.05], [0.22, 1.25], [0.24, 1.36], [0.2, 1.43], [0.08, 1.46], [0, 1.46]],
    10,
  );
  const hat = lathe([[0, 1.66], [0.31, 1.66], [0.3, 1.68], [0.17, 1.77], [0.05, 1.86], [0, 1.88]], 12);
  return merge([flat(tunic), flat(hat)]);
}

/**
 * Head, aiming arms, rifle, woven vest straps, pouches, bedroll and hat rim,
 * colored per vertex so they share one draw call. Pose: rifle shouldered,
 * both hands on it, pointing down the road (−Z).
 */
function createDetailGeometry(): THREE.BufferGeometry {
  const parts = [
    paint(blob(0.11, 0.125, 0.115, 0, 1.56, -0.02), PALETTE.skin),
    paint(boxAt(0.08, 0.08, 0.09, 0, 1.47, 0), PALETTE.skin), // neck
    // Arms: right hand on the grip, left hand forward under the barrel.
    paint(limb(v(0.2, 1.38, 0.02), v(0.13, 1.27, -0.2), 0.055), PALETTE.straw),
    paint(limb(v(-0.2, 1.38, 0.02), v(-0.06, 1.27, -0.3), 0.055), PALETTE.straw),
    paint(limb(v(-0.06, 1.27, -0.3), v(0.04, 1.27, -0.5), 0.045), PALETTE.skin),
    paint(blob(0.045, 0.045, 0.05, 0.11, 1.26, -0.24, 6), PALETTE.skin),
    paint(blob(0.045, 0.045, 0.05, 0.05, 1.26, -0.52, 6), PALETTE.skin),
    // Rifle: stock at the shoulder, body, barrel.
    paint(boxAt(0.06, 0.1, 0.24, 0.1, 1.3, -0.04), PALETTE.wood),
    paint(boxAt(0.07, 0.09, 0.42, 0.08, 1.31, -0.36), PALETTE.gunMetal),
    paint(boxAt(0.03, 0.03, 0.28, 0.07, 1.31, -0.71), PALETTE.gunMetal),
    paint(boxAt(0.04, 0.1, 0.06, 0.08, 1.22, -0.3), PALETTE.gunMetal), // magazine
    // Woven vest straps and belt pouches.
    paint(boxAt(0.06, 0.5, 0.02, -0.1, 1.2, -0.22), PALETTE.wood),
    paint(boxAt(0.06, 0.5, 0.02, 0.1, 1.2, -0.22), PALETTE.wood),
    paint(lathe([[0, 0.92], [0.235, 0.92], [0.235, 0.98], [0, 0.98]], 10), PALETTE.wood),
    paint(boxAt(0.1, 0.09, 0.07, -0.14, 0.94, -0.21), PALETTE.woodLight),
    paint(boxAt(0.1, 0.09, 0.07, 0.14, 0.94, -0.21), PALETTE.woodLight),
    paint(lathe([[0, 1.655], [0.32, 1.655], [0.32, 1.67], [0, 1.67]], 12), PALETTE.straw), // hat rim
  ];
  const bedroll = new THREE.CylinderGeometry(0.08, 0.08, 0.42, 7);
  bedroll.rotateZ(Math.PI / 2);
  bedroll.translate(0, 1.33, 0.22);
  parts.push(paint(bedroll, PALETTE.straw));
  return merge(parts.map(flat));
}

/** One leg hanging from the hip at the origin: trousers, shin wrap and a sandal. */
function createLegGeometry(): THREE.BufferGeometry {
  return merge(
    [
      paint(limb(v(0, -0.02, 0), v(0, -0.42, 0.02), 0.08), PALETTE.zombiePants),
      paint(limb(v(0, -0.44, 0.02), v(0, -0.76, 0), 0.065), PALETTE.wood),
      paint(blob(0.065, 0.04, 0.12, 0, -0.83, -0.04, 6), PALETTE.wood),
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
