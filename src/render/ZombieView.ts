import * as THREE from 'three';
import { GameEvent, type EventQueue } from '../core/EventQueue';
import type { Game } from '../core/Game';
import { blob, flat, limb, merge, paint } from './geometry';
import { PALETTE } from './palette';

/** Per-kind draw scale, on top of the 1.15× base (zombies stand about as tall as the guards). */
const KIND_SCALE = [1.15, 1.06, 2.05];
const KIND_TINT = [new THREE.Color(1, 1, 1), new THREE.Color(1.25, 0.95, 0.75), new THREE.Color(0.75, 0.95, 0.8)];
const WHITE = new THREE.Color(1, 1, 1);
const FLASH_TIME = 0.05; // PRD 6: 0.05 s white flash
const CORPSE_CAPACITY = 160;
const CORPSE_TIME = 0.75;

/**
 * Zombies as one InstancedMesh (+1 for falling corpses). Hit flash and tint
 * variety go through instanceColor. Corpses are spawned from kill events and
 * tip over backwards, sink and scroll away. Never mutates game state.
 */
export class ZombieView {
  readonly root = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly legs: THREE.InstancedMesh;
  private readonly legM = new THREE.Matrix4();
  private readonly hip = new THREE.Matrix4();
  private readonly swing = new THREE.Matrix4();
  private readonly corpses: THREE.InstancedMesh;

  // Corpse ring buffer (render-only state).
  private readonly cX = new Float32Array(CORPSE_CAPACITY);
  private readonly cZ = new Float32Array(CORPSE_CAPACITY);
  private readonly cT = new Float32Array(CORPSE_CAPACITY).fill(CORPSE_TIME);
  private readonly cScale = new Float32Array(CORPSE_CAPACITY);
  private readonly cSpin = new Float32Array(CORPSE_CAPACITY);
  private cNext = 0;

  private readonly m = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor(capacity: number) {
    this.root.name = 'zombies';
    const geo = createWalkerGeometry();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });

    this.legs = new THREE.InstancedMesh(createZombieLegGeometry(), mat, capacity * 2);
    this.legs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.legs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 6).fill(1), 3);
    this.legs.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.legs.frustumCulled = false;
    this.legs.castShadow = true;
    this.legs.count = 0;
    this.root.add(this.legs);

    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.root.add(this.mesh);

    this.corpses = new THREE.InstancedMesh(createCorpseGeometry(), mat, CORPSE_CAPACITY);
    this.corpses.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.corpses.frustumCulled = false;
    this.corpses.count = 0;
    this.root.add(this.corpses);
  }

  /** Phones skip zombie shadows: a full horde would double the triangle count. */
  setShadows(on: boolean): void {
    this.mesh.castShadow = on;
    this.legs.castShadow = on;
  }

  update(game: Game, alpha: number, dt: number): void {
    this.consumeEvents(game.events);
    this.drawLive(game, alpha);
    this.drawCorpses(game, dt);
  }

  private drawLive(game: Game, alpha: number): void {
    const z = game.zombies;
    const time = game.state.time;
    let drawn = 0;
    for (let i = 0; i < z.highWater; i++) {
      if (z.alive[i] !== 1) continue;
      const seed = z.seed[i] ?? 0;
      const k = KIND_SCALE[z.kind[i] ?? 0] ?? 1;
      const x = (z.prevX[i] ?? 0) + ((z.x[i] ?? 0) - (z.prevX[i] ?? 0)) * alpha;
      const zz = (z.prevZ[i] ?? 0) + ((z.z[i] ?? 0) - (z.prevZ[i] ?? 0)) * alpha;
      const phase = time * 6 + seed * 20;
      this.pos.set(x, Math.abs(Math.sin(phase)) * 0.06, zz);
      this.euler.set(0.12, (seed - 0.5) * 0.5, Math.sin(phase) * 0.12); // lean in, shamble
      this.quat.setFromEuler(this.euler);
      this.scale.setScalar(k * (0.92 + seed * 0.16));
      this.m.compose(this.pos, this.quat, this.scale);
      this.mesh.setMatrixAt(drawn, this.m);

      const flash = time - (z.lastHit[i] ?? -1) < FLASH_TIME;
      if (flash) this.color.setRGB(3, 3, 3);
      else this.color.copy(KIND_TINT[z.kind[i] ?? 0] ?? WHITE).multiplyScalar(0.82 + seed * 0.3);
      this.mesh.setColorAt(drawn, this.color);
      // Stiff shuffling legs, out of step with each other.
      const stride = Math.sin(phase * 1.3) * 0.45;
      this.writeLeg(drawn * 2, -0.12, stride);
      this.writeLeg(drawn * 2 + 1, 0.12, -stride);
      drawn++;
    }
    this.mesh.count = drawn;
    this.legs.count = drawn * 2;
    this.legs.instanceMatrix.needsUpdate = true;
    if (this.legs.instanceColor) this.legs.instanceColor.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Leg = body matrix (in `m`) × hip offset × swing; shares the body's tint (in `color`). */
  private writeLeg(index: number, hipX: number, angle: number): void {
    this.hip.makeTranslation(hipX, ZOMBIE_HIP, 0);
    this.swing.makeRotationX(angle);
    this.legM.multiplyMatrices(this.m, this.hip).multiply(this.swing);
    this.legs.setMatrixAt(index, this.legM);
    this.legs.setColorAt(index, this.color);
  }

  private consumeEvents(events: EventQueue): void {
    for (let e = 0; e < events.length; e++) {
      const type = events.type[e];
      if (type !== GameEvent.ZombieKilled && type !== GameEvent.ZombieContact) continue;
      const c = this.cNext;
      this.cNext = (this.cNext + 1) % CORPSE_CAPACITY;
      this.cX[c] = events.x[e] ?? 0;
      this.cZ[c] = events.z[e] ?? 0;
      this.cT[c] = 0;
      const kind = type === GameEvent.ZombieKilled ? (events.a[e] ?? 0) : 0;
      this.cScale[c] = KIND_SCALE[kind] ?? 1;
      this.cSpin[c] = ((c * 0.618) % 1) - 0.5;
    }
  }

  private drawCorpses(game: Game, dt: number): void {
    const scroll = game.state.paused ? 0 : game.scrollSpeed * dt;
    let drawn = 0;
    for (let c = 0; c < CORPSE_CAPACITY; c++) {
      const t = this.cT[c] ?? CORPSE_TIME;
      if (t >= CORPSE_TIME) continue;
      const nt = t + dt;
      this.cT[c] = nt;
      this.cZ[c] = (this.cZ[c] ?? 0) + scroll;
      const k = Math.min(nt / CORPSE_TIME, 1);
      const fall = Math.min(nt / 0.25, 1);
      this.pos.set(this.cX[c] ?? 0, -0.9 * k * k, this.cZ[c] ?? 0);
      // Tip over backwards (away from the squad, toward −Z).
      this.euler.set(-1.45 * (1 - (1 - fall) * (1 - fall)), (this.cSpin[c] ?? 0) * 0.8, 0);
      this.quat.setFromEuler(this.euler);
      this.scale.setScalar((this.cScale[c] ?? 1) * (1 - 0.35 * k));
      this.m.compose(this.pos, this.quat, this.scale);
      this.corpses.setMatrixAt(drawn++, this.m);
    }
    this.corpses.count = drawn;
    this.corpses.instanceMatrix.needsUpdate = true;
  }
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** Body parts are authored short and stretched to adult proportions. */
const STRETCH = 1.12;
const ZOMBIE_HIP = 0.62 * STRETCH;

/** Hunched zombie facing +Z (toward the squad): torso, lolling head, arms reaching forward. */
function createWalkerGeometry(): THREE.BufferGeometry {
  const parts = [
    paint(blob(0.22, 0.2, 0.15, 0, 0.66, 0, 7), PALETTE.zombiePants), // hips
    paint(blob(0.25, 0.3, 0.17, 0, 0.98, 0.05, 8), PALETTE.zombieShirt), // torso, leaning in
        paint(blob(0.15, 0.16, 0.15, 0.03, 1.38, 0.14, 8), PALETTE.zombieSkin), // head
    paint(blob(0.1, 0.05, 0.06, 0.03, 1.27, 0.24, 6), PALETTE.zombieSkin), // jaw
    paint(blob(0.03, 0.025, 0.02, -0.03, 1.4, 0.28, 4), 0x2a2420), // eyes
    paint(blob(0.03, 0.025, 0.02, 0.09, 1.4, 0.28, 4), 0x2a2420),
    paint(limb(v(-0.24, 1.15, 0.05), v(-0.27, 1.08, 0.5), 0.065, 5), PALETTE.zombieSkin), // arms
    paint(limb(v(0.24, 1.15, 0.05), v(0.3, 1.02, 0.46), 0.065, 5), PALETTE.zombieSkin),
    paint(blob(0.07, 0.05, 0.08, -0.27, 1.07, 0.56, 6), PALETTE.zombieSkin), // hands
    paint(blob(0.07, 0.05, 0.08, 0.3, 1.01, 0.52, 6), PALETTE.zombieSkin),
  ];
  const g = merge(parts.map(flat));
  g.scale(1, STRETCH, 1);
  return g;
}

/** One leg hanging from the hip at the origin. */
function createZombieLegGeometry(): THREE.BufferGeometry {
  return merge(
    [
      paint(limb(v(0, 0, 0), v(0, -0.5, 0.02), 0.075, 5), PALETTE.zombiePants),
      paint(blob(0.07, 0.05, 0.12, 0, -0.6, 0.04, 6), 0x3a3530),
    ].map(flat),
  ).scale(1, STRETCH, 1);
}

/** Corpses don't animate, so their legs are baked in. */
function createCorpseGeometry(): THREE.BufferGeometry {
  const legs = [-0.12, 0.12].map((x) => {
    const g = createZombieLegGeometry();
    g.translate(x, ZOMBIE_HIP, 0);
    return g;
  });
  return merge([createWalkerGeometry(), ...legs]);
}
