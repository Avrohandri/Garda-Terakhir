import * as THREE from 'three';
import type { WorldState } from '../core/Game';
import { visibleSoldierCount, type FormationSlot } from '../logic/formation';
import { boxAt, merge } from './geometry';
import { PALETTE } from './palette';

const POP_TIME = 0.28;
const DIE_TIME = 0.45;
const BOB_HEIGHT = 0.07;
const BOB_SPEED = 11;

const enum Phase {
  Dead = 0,
  Alive = 1,
  Dying = 2,
}

/**
 * Draws up to `maxVisible` soldiers with three InstancedMeshes (uniform, details,
 * blob shadow) = 3 draw calls regardless of squad size. New soldiers pop in with
 * an overshoot; removed soldiers tip over, sink and are left behind on the road.
 * Purely visual: reads WorldState, never writes it.
 */
export class SquadView {
  readonly root = new THREE.Group();
  /** Uniform color = weapon tier skin (PRD 4.1); M4 swaps this color. */
  readonly uniformMaterial: THREE.MeshLambertMaterial;

  private readonly uniform: THREE.InstancedMesh;
  private readonly details: THREE.InstancedMesh;
  private readonly shadows: THREE.InstancedMesh;

  private readonly phase: Uint8Array;
  private readonly timer: Float32Array;
  /** World X/Z where a dying soldier fell (it then scrolls away with the road). */
  private readonly fallX: Float32Array;
  private readonly fallZ: Float32Array;

  private readonly m = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();

  constructor(private readonly maxVisible: number) {
    this.root.name = 'squad';
    this.uniformMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.squadBlue });

    this.uniform = this.createInstanced(createUniformGeometry(), this.uniformMaterial);
    this.details = this.createInstanced(createDetailGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    const shadowGeo = new THREE.CircleGeometry(0.36, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadows = this.createInstanced(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
    );

    this.phase = new Uint8Array(maxVisible);
    this.timer = new Float32Array(maxVisible);
    this.fallX = new Float32Array(maxVisible);
    this.fallZ = new Float32Array(maxVisible);
  }

  /**
   * @param squadX interpolated squad center X
   * @param dt real frame time (animations are cosmetic, so they run on render time)
   */
  update(state: WorldState, formation: readonly FormationSlot[], squadX: number, scrollSpeed: number, dt: number): void {
    const visible = visibleSoldierCount(state.squadCount, this.maxVisible);
    const scroll = state.paused ? 0 : scrollSpeed * dt;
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

      if (phase === Phase.Alive) {
        const s = easeOutBack(Math.min(t / POP_TIME, 1));
        const bob = Math.abs(Math.sin(state.time * BOB_SPEED + i * 1.7)) * BOB_HEIGHT;
        this.pos.set(squadX + slot.x, bob, slot.z);
        this.euler.set(-0.08, 0, Math.sin(state.time * BOB_SPEED * 0.5 + i) * 0.05);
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
      // Shadow stays flat on the road and fades out by shrinking.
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
  }

  private writeHidden(i: number): void {
    this.m.makeScale(0, 0, 0);
    this.uniform.setMatrixAt(i, this.m);
    this.details.setMatrixAt(i, this.m);
    this.shadows.setMatrixAt(i, this.m);
  }

  private createInstanced(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, this.maxVisible);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; // instances move; the base bounding sphere is meaningless
    mesh.count = 0;
    this.root.add(mesh);
    return mesh;
  }
}

/** Body + helmet: everything tinted by the tier color. */
function createUniformGeometry(): THREE.BufferGeometry {
  const body = new THREE.CapsuleGeometry(0.24, 0.5, 3, 8);
  body.translate(0, 0.24 + 0.25 + 0.04, 0);
  const helmet = new THREE.SphereGeometry(0.21, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  helmet.translate(0, 1.2, 0);
  const pack = boxAt(0.34, 0.36, 0.18, 0, 0.72, 0.22);
  return merge([body, helmet, pack]);
}

/** Face + rifle, colored per vertex so they share one draw call. */
function createDetailGeometry(): THREE.BufferGeometry {
  const head = new THREE.SphereGeometry(0.18, 10, 8);
  head.translate(0, 1.12, -0.01);
  paint(head, PALETTE.skin);
  const gun = boxAt(0.08, 0.1, 0.62, 0.17, 0.82, -0.3);
  paint(gun, PALETTE.gunMetal);
  const arm = boxAt(0.1, 0.1, 0.34, 0.17, 0.76, -0.1);
  paint(arm, PALETTE.skin);
  return merge([head, gun, arm]);
}

function paint(geo: THREE.BufferGeometry, hex: number): void {
  const color = new THREE.Color(hex);
  const count = geo.attributes.position?.count ?? 0;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}
