import * as THREE from 'three';
import type { Game } from '../core/Game';
import { GlowSprites } from './GlowSprites';

/** Width of the laser (m): thick enough to read as a neon beam from the gameplay camera. */
const TRACER_WIDTH = 0.42;
/** Tail length limits (m). Between them it follows the gap to the previous shot. */
const TAIL_MIN = 3.5;
const TAIL_MAX = 12;
/** The tail stops this much short of the shot before it, so fast guns still flicker a little. */
const TAIL_GAP = 0.9;
/** Neon yellow for every gun: yellow halo, white-yellow core (additive light, the user's pick). */
const LASER_TINT = 0xffe414;
const HEAD_GLOW = 0xffd21a;

/**
 * Neon-yellow laser streams (Dec 2026, user: "peluru seperti laser kuning neon agak
 * tebal, samakan dengan video referensi"). Each bullet is a ribbon of two crossed
 * quads (so it reads from any angle) whose tail reaches back almost to the shot
 * before it, so a firing guard shows one continuous glowing beam. Bright head,
 * steady body, soft fade only at the very end of the tail. One InstancedMesh + one
 * glow pool for the heads.
 */
export class BulletView {
  readonly mesh: THREE.InstancedMesh;
  /** Glowing bullet heads. */
  readonly glow: GlowSprites;
  private readonly m = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly trail = new THREE.Vector3(1, 1, 1);

  constructor(capacity: number) {
    const geo = createRibbonGeometry();
    const material = createTracerMaterial();
    this.mesh = new THREE.InstancedMesh(geo, material, capacity);
    this.mesh.name = 'bullets';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.glow = new GlowSprites(capacity);
    this.mesh.add(this.glow.mesh);
  }

  update(game: Game, alpha: number): void {
    const b = game.bullets;
    const y = game.tuning.combat.muzzleHeight;
    const speed = game.tuning.combat.bulletSpeed;
    // Gap between two shots of one guard = how far a bullet flies between them.
    const weapon = game.data.weapons[game.state.weaponId];
    const spacing = speed / (weapon.fireRate * game.state.rateMult);
    const tail = Math.min(TAIL_MAX, Math.max(TAIL_MIN, spacing - TAIL_GAP));
    let drawn = 0;
    this.glow.begin();
    const live = game.phase.state === 'Playing' || game.phase.state === 'BossFight';
    for (let i = 0; live && i < b.highWater; i++) {
      if (b.alive[i] !== 1) continue;
      const x = (b.prevX[i] ?? 0) + ((b.x[i] ?? 0) - (b.prevX[i] ?? 0)) * alpha;
      const z = (b.prevZ[i] ?? 0) + ((b.z[i] ?? 0) - (b.prevZ[i] ?? 0)) * alpha;
      // Local −Z of the tracer points along the flight direction.
      const yaw = Math.atan2(-(b.dx[i] ?? 0), -(b.dz[i] ?? -1));
      this.quat.setFromAxisAngle(this.up, yaw);
      this.pos.set(x, y, z);
      // A fresh bullet's streak only reaches back to the muzzle, never behind the shooter.
      this.trail.z = Math.min(tail, (b.age[i] ?? 0) * speed + 0.15);
      this.m.compose(this.pos, this.quat, this.trail);
      this.mesh.setMatrixAt(drawn++, this.m);
      this.glow.add(x, y, z, 0.8, HEAD_GLOW, 0.95);
    }
    this.glow.end();
    this.mesh.count = drawn;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/**
 * Two quads crossed along the flight axis (one flat, one upright), 1 m long. The
 * head is at z = 0 and the tail trails toward +Z; uv.y runs 1 (head) → 0 (tail).
 */
function createRibbonGeometry(): THREE.BufferGeometry {
  // One meter long: the instance's Z scale sets the tail length.
  const flat = new THREE.PlaneGeometry(TRACER_WIDTH, 1);
  flat.rotateX(-Math.PI / 2); // lies in XZ, uv.y = 1 at −Z end
  flat.translate(0, 0, 0.5);
  const upright = new THREE.PlaneGeometry(TRACER_WIDTH, 1);
  upright.rotateX(-Math.PI / 2);
  upright.rotateZ(Math.PI / 2);
  upright.translate(0, 0, 0.5);
  const geo = new THREE.BufferGeometry();
  const merge = [flat, upright];
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  let offset = 0;
  for (const g of merge) {
    position.push(...(g.attributes.position?.array ?? []));
    uv.push(...(g.attributes.uv?.array ?? []));
    for (const i of g.index?.array ?? []) index.push(i + offset);
    offset += g.attributes.position?.count ?? 0;
    g.dispose();
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

/**
 * Additive neon light: a hot white-yellow core inside a yellow halo. The beam
 * keeps its brightness down the tail and only fades over the last stretch.
 * (A thicker, saturated "painted" version was tried and rejected as too heavy.)
 */
function createTracerMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTint: { value: new THREE.Color(LASER_TINT) } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      varying vec2 vUv;
      void main() {
        float across = 1.0 - abs(vUv.x - 0.5) * 2.0;   // 1 on the axis, 0 at the edges
        // Steady body, a hotter head, a soft fade over the last third of the tail.
        float along = smoothstep(0.0, 0.35, vUv.y) * (0.8 + 0.35 * vUv.y);
        float core = smoothstep(0.55, 0.95, across);
        float halo = across * across;
        vec3 color = mix(uTint, vec3(1.0, 1.0, 0.82), core * 0.7);
        float a = (halo * 0.85 + core * 0.9) * along;
        gl_FragColor = vec4(color * a, a);
      }`,
  });
}
