import * as THREE from 'three';
import { GameEvent, type EventQueue } from '../core/EventQueue';
import type { Game } from '../core/Game';
import { boxAt, merge } from './geometry';
import { PALETTE } from './palette';

/** Per-kind draw scale, indexed like ENEMY_KINDS (walker, runner, brute). */
const KIND_SCALE = [1, 0.92, 1.8];
const FLASH_TIME = 0.06;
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
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.root.add(this.mesh);

    this.corpses = new THREE.InstancedMesh(geo, mat, CORPSE_CAPACITY);
    this.corpses.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.corpses.frustumCulled = false;
    this.corpses.count = 0;
    this.root.add(this.corpses);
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
      else this.color.setScalar(0.82 + seed * 0.3);
      this.mesh.setColorAt(drawn, this.color);
      drawn++;
    }
    this.mesh.count = drawn;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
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
    events.clear();
  }

  private drawCorpses(game: Game, dt: number): void {
    const scroll = game.state.paused || game.phase.state === 'Lose' ? 0 : game.tuning.world.scrollSpeed * dt;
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

/** Low-poly shambling zombie facing +Z (toward the squad), arms reaching forward. */
function createWalkerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, hex: number): void => {
    paint(g, hex);
    parts.push(g);
  };
  add(boxAt(0.16, 0.62, 0.18, -0.12, 0.31, 0), PALETTE.zombiePants);
  add(boxAt(0.16, 0.62, 0.18, 0.12, 0.31, 0), PALETTE.zombiePants);
  add(boxAt(0.46, 0.56, 0.26, 0, 0.9, 0), PALETTE.zombieShirt);
  const head = new THREE.BoxGeometry(0.3, 0.3, 0.28);
  head.translate(0, 1.36, 0.04);
  add(head, PALETTE.zombieSkin);
  add(boxAt(0.12, 0.12, 0.5, -0.27, 1.06, 0.26), PALETTE.zombieSkin);
  add(boxAt(0.12, 0.12, 0.5, 0.27, 1.06, 0.26), PALETTE.zombieSkin);
  return merge(parts);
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
