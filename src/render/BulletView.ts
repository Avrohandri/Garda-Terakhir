import * as THREE from 'three';
import type { Game } from '../core/Game';
import { GlowSprites } from './GlowSprites';

const TRACER_LENGTH = 3.4;
const TRACER_WIDTH = 0.34;

/** Tracer color per weapon tier skin: gold, hot orange, violet plasma. */
const TRACER_TINTS: Record<string, { core: number; glow: number }> = {
  teal: { core: 0xffb81f, glow: 0xff8a14 },
  amber: { core: 0xff8a1f, glow: 0xff4a10 },
  violet: { core: 0xd46bff, glow: 0xa83cff },
};

/**
 * Glowing tracer ribbons for every live bullet: two crossed quads per bullet (so
 * they read from any angle), white-hot at the head and fading down the tail,
 * plus a glow on each head. One InstancedMesh + one glow pool.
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
  private readonly tint: { value: THREE.Color };
  private skin = '';
  private glowHex = 0xffa030;

  constructor(capacity: number) {
    const geo = createRibbonGeometry();
    const material = createTracerMaterial();
    this.tint = material.uniforms.uTint as { value: THREE.Color };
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
    const skin = game.data.weapons[game.state.weaponId].skin;
    if (skin !== this.skin) {
      this.skin = skin;
      const t = TRACER_TINTS[skin] ?? TRACER_TINTS.teal;
      this.tint.value.setHex(t?.core ?? 0xffe27a);
      this.glowHex = t?.glow ?? 0xffa030;
    }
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
      this.trail.z = Math.min(1, ((b.age[i] ?? 0) * speed + 0.15) / TRACER_LENGTH);
      this.m.compose(this.pos, this.quat, this.trail);
      this.mesh.setMatrixAt(drawn++, this.m);
      this.glow.add(x, y, z, 0.75, this.glowHex, 0.9);
    }
    this.glow.end();
    this.mesh.count = drawn;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/**
 * Two quads crossed along the flight axis (one flat, one upright). The head is at
 * z = 0 and the tail trails toward +Z; uv.y runs 1 (head) → 0 (tail).
 */
function createRibbonGeometry(): THREE.BufferGeometry {
  const flat = new THREE.PlaneGeometry(TRACER_WIDTH, TRACER_LENGTH);
  flat.rotateX(-Math.PI / 2); // lies in XZ, uv.y = 1 at −Z end
  flat.translate(0, 0, TRACER_LENGTH / 2);
  const upright = new THREE.PlaneGeometry(TRACER_WIDTH, TRACER_LENGTH);
  upright.rotateX(-Math.PI / 2);
  upright.rotateZ(Math.PI / 2);
  upright.translate(0, 0, TRACER_LENGTH / 2);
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

/** Additive, white-hot core fading into the tier tint and out along the tail. */
function createTracerMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTint: { value: new THREE.Color(0xffe27a) } },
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
        float along = pow(vUv.y, 1.25);                 // bright head, fading tail
        float core = smoothstep(0.6, 1.0, across);
        float soft = across * across;
        vec3 color = mix(uTint, vec3(1.0, 0.97, 0.85), core * 0.35);
        float a = (soft * 0.95 + core * 0.55) * along;
        gl_FragColor = vec4(color * a, a);
      }`,
  });
}
