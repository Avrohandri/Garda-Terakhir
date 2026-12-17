import * as THREE from 'three';
import { uploadInstances } from './instancing';
import { GameEvent, type EventQueue } from '../core/EventQueue';
import type { Game } from '../core/Game';
import { ENEMY_KINDS } from '../entities/Zombies';
import { addOutline, toonMaterial } from './toon';
import { createGhostBody, createGhostLeg, createGhostStatue, GHOST_LOOKS, ghostPose, type GhostLook } from './ghosts';

const FLASH_TIME = 0.05; // PRD 6: 0.05 s white flash
/** A hit squashes a ghost flat and wide for a moment, then it springs back (s). */
const SQUASH_TIME = 0.12;
const CORPSE_CAPACITY = 160;
const CORPSE_TIME = 0.75;
/** Ink outline thickness around a ghost (m). */
const GHOST_OUTLINE = 0.045;

interface KindMeshes {
  look: GhostLook;
  body: THREE.InstancedMesh;
  legs: THREE.InstancedMesh | null;
  corpses: THREE.InstancedMesh;
  drawn: number;
  corpseCount: number;
}

/**
 * The horde: one InstancedMesh per ghost type (+ swinging legs for the ones
 * that walk, + falling corpses). Hit flash and tint variety go through
 * instanceColor. Corpses come from kill events: they tip over backwards, sink
 * and scroll away. Never mutates game state.
 */
export class ZombieView {
  readonly root = new THREE.Group();
  private readonly kinds: KindMeshes[];

  // Corpse ring buffer (render-only state).
  private readonly cX = new Float32Array(CORPSE_CAPACITY);
  private readonly cZ = new Float32Array(CORPSE_CAPACITY);
  private readonly cT = new Float32Array(CORPSE_CAPACITY).fill(CORPSE_TIME);
  private readonly cKind = new Uint8Array(CORPSE_CAPACITY);
  private readonly cSpin = new Float32Array(CORPSE_CAPACITY);
  private cNext = 0;

  private readonly m = new THREE.Matrix4();
  private readonly legM = new THREE.Matrix4();
  private readonly hip = new THREE.Matrix4();
  private readonly swing = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private readonly pose = { y: 0, pitch: 0, yaw: 0, roll: 0, squash: 1, stride: 0 };

  constructor(capacity: number) {
    this.root.name = 'ghosts';
    const solid = toonMaterial({ vertexColors: true });
    const fire = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.kinds = ENEMY_KINDS.map((id) => {
      const look = GHOST_LOOKS[id];
      const mat = look.glow ? fire : solid;
      const body = instanced(createGhostBody(id), mat, capacity, true);
      const legGeo = createGhostLeg(id);
      const legs = legGeo ? instanced(legGeo, mat, capacity * 2, true) : null;
      const corpses = instanced(createGhostStatue(id), mat, CORPSE_CAPACITY, false);
      this.root.add(body, corpses);
      if (legs) this.root.add(legs);
      // Flames stay a soft glow; everything else gets the ink line, like the squad and props
      // (user: outlines must look the same everywhere, so the horde no longer loses them first).
      if (!look.glow) for (const mesh of [body, legs, corpses]) if (mesh) addOutline(mesh, GHOST_OUTLINE);
      return { look, body, legs, corpses, drawn: 0, corpseCount: 0 };
    });
  }

  /** Phones skip ghost shadows: a full horde would double the triangle count. */
  setShadows(on: boolean): void {
    for (const k of this.kinds) {
      k.body.castShadow = on;
      if (k.legs) k.legs.castShadow = on;
    }
  }

  update(game: Game, alpha: number, dt: number): void {
    this.consumeEvents(game.events);
    this.drawLive(game, alpha);
    this.drawCorpses(game, dt);
  }

  private drawLive(game: Game, alpha: number): void {
    const z = game.zombies;
    const time = game.state.time;
    const pose = this.pose;
    for (const k of this.kinds) k.drawn = 0;
    for (let i = 0; i < z.highWater; i++) {
      if (z.alive[i] !== 1) continue;
      const k = this.kinds[z.kind[i] ?? 0];
      if (!k) continue;
      const seed = z.seed[i] ?? 0;
      const x = (z.prevX[i] ?? 0) + ((z.x[i] ?? 0) - (z.prevX[i] ?? 0)) * alpha;
      const zz = (z.prevZ[i] ?? 0) + ((z.z[i] ?? 0) - (z.prevZ[i] ?? 0)) * alpha;
      ghostPose(k.look.motion, time, seed, pose);
      this.pos.set(x, pose.y, zz);
      this.euler.set(pose.pitch, pose.yaw, pose.roll);
      this.quat.setFromEuler(this.euler);
      const size = 0.94 + seed * 0.12;
      const since = time - (z.lastHit[i] ?? -1);
      const hit = since < SQUASH_TIME ? 1 - since / SQUASH_TIME : 0;
      this.scale.set(size * (1 + 0.16 * hit), size * pose.squash * (1 - 0.2 * hit), size * (1 + 0.16 * hit));
      this.m.compose(this.pos, this.quat, this.scale);
      const n = k.drawn++;
      k.body.setMatrixAt(n, this.m);

      const flash = time - (z.lastHit[i] ?? -1) < FLASH_TIME;
      if (flash) this.color.setScalar(k.look.glow ? 2 : 3);
      else this.color.setScalar(0.86 + seed * 0.24);
      k.body.setColorAt(n, this.color);
      if (k.legs) {
        this.writeLeg(k, n * 2, -k.look.hipX, pose.stride);
        this.writeLeg(k, n * 2 + 1, k.look.hipX, -pose.stride);
      }
    }
    for (const k of this.kinds) {
      finish(k.body, k.drawn);
      if (k.legs) finish(k.legs, k.drawn * 2);
    }
  }

  /** Leg = body matrix (in `m`) × hip offset × swing; shares the body's tint (in `color`). */
  private writeLeg(k: KindMeshes, index: number, hipX: number, angle: number): void {
    if (!k.legs) return;
    this.hip.makeTranslation(hipX, k.look.hipY, 0);
    this.swing.makeRotationX(angle);
    this.legM.multiplyMatrices(this.m, this.hip).multiply(this.swing);
    k.legs.setMatrixAt(index, this.legM);
    k.legs.setColorAt(index, this.color);
  }

  private consumeEvents(events: EventQueue): void {
    for (let e = 0; e < events.length; e++) {
      const type = events.type[e];
      if (type !== GameEvent.ZombieKilled) continue;
      const c = this.cNext;
      this.cNext = (this.cNext + 1) % CORPSE_CAPACITY;
      this.cX[c] = events.x[e] ?? 0;
      this.cZ[c] = events.z[e] ?? 0;
      this.cT[c] = 0;
      this.cKind[c] = events.a[e] ?? 0;
      this.cSpin[c] = ((c * 0.618) % 1) - 0.5;
    }
  }

  private drawCorpses(game: Game, dt: number): void {
    const scroll = game.state.paused ? 0 : game.scrollSpeed * dt;
    for (const k of this.kinds) k.corpseCount = 0;
    for (let c = 0; c < CORPSE_CAPACITY; c++) {
      const t = this.cT[c] ?? CORPSE_TIME;
      if (t >= CORPSE_TIME) continue;
      const k = this.kinds[this.cKind[c] ?? 0];
      if (!k) continue;
      const nt = t + dt;
      this.cT[c] = nt;
      this.cZ[c] = (this.cZ[c] ?? 0) + scroll;
      const p = Math.min(nt / CORPSE_TIME, 1);
      const fall = Math.min(nt / 0.25, 1);
      this.pos.set(this.cX[c] ?? 0, -0.9 * p * p, this.cZ[c] ?? 0);
      // Tip over backwards (away from the squad, toward −Z), then shrink away like a spirit fading.
      this.euler.set(-1.45 * (1 - (1 - fall) * (1 - fall)), (this.cSpin[c] ?? 0) * 0.8, 0);
      this.quat.setFromEuler(this.euler);
      this.scale.setScalar(1 - 0.6 * p);
      this.m.compose(this.pos, this.quat, this.scale);
      k.corpses.setMatrixAt(k.corpseCount++, this.m);
    }
    for (const k of this.kinds) finish(k.corpses, k.corpseCount);
  }
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number, tinted: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (tinted) {
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  mesh.frustumCulled = false;
  mesh.castShadow = tinted;
  mesh.count = 0;
  mesh.visible = false;
  return mesh;
}

/** Publishes `count` instances; empty meshes are hidden so they cost no draw call. */
function finish(mesh: THREE.InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.visible = count > 0;
  if (count === 0) return;
  uploadInstances(mesh.instanceMatrix, count);
  uploadInstances(mesh.instanceColor, count);
}
