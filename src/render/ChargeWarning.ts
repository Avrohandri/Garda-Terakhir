import * as THREE from 'three';
import type { Game } from '../core/Game';
import { ENEMY_KINDS } from '../entities/Zombies';

/** Up to this many charging columns are marked at once. */
const MAX_LANES = 3;
/** A charger farther than this (m) is not marked yet. */
const WARN_FROM = -46;
const STRIP_WIDTH = 1.3;

/**
 * Warns of ghosts that charge dead straight (babi ngepet, `seekSpeed` 0): a red
 * strip on the road from the front charger to the squad's line, with chevrons
 * racing toward the camera, so the player has time to step out of the lane.
 * Cosmetic only; one draw call per marked lane, none when no charger is coming.
 */
export class ChargeWarning {
  readonly root = new THREE.Group();
  private readonly strips: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private readonly laneX = new Float32Array(MAX_LANES);
  private readonly laneZ = new Float32Array(MAX_LANES);
  private readonly chargers: boolean[];

  constructor() {
    this.root.name = 'charge-warning';
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
    for (let i = 0; i < MAX_LANES; i++) {
      const strip = new THREE.Mesh(geo, createStripMaterial());
      strip.visible = false;
      strip.renderOrder = 2;
      strip.frustumCulled = false;
      this.strips.push(strip);
      this.root.add(strip);
    }
    this.chargers = [];
  }

  update(game: Game, alpha: number, time: number): void {
    if (this.chargers.length === 0) {
      for (const id of ENEMY_KINDS) this.chargers.push(game.data.enemies.types[id].seekSpeed === 0);
    }
    // Front-most charger per lane (chargers keep their x, so a column shares one lane).
    let lanes = 0;
    const z = game.zombies;
    for (let i = 0; i < z.highWater; i++) {
      if (z.alive[i] !== 1 || !this.chargers[z.kind[i] ?? 0]) continue;
      const zz = (z.prevZ[i] ?? 0) + ((z.z[i] ?? 0) - (z.prevZ[i] ?? 0)) * alpha;
      if (zz < WARN_FROM || zz > -1) continue;
      const x = z.x[i] ?? 0;
      let k = 0;
      while (k < lanes && Math.abs((this.laneX[k] ?? 0) - x) > STRIP_WIDTH) k++;
      if (k === lanes) {
        if (lanes === MAX_LANES) continue;
        lanes++;
        this.laneX[k] = x;
        this.laneZ[k] = zz;
      } else if (zz > (this.laneZ[k] ?? 0)) {
        this.laneZ[k] = zz;
      }
    }
    this.strips.forEach((strip, k) => {
      strip.visible = k < lanes;
      if (!strip.visible) return;
      const front = this.laneZ[k] ?? 0;
      // From just ahead of the charger to 2 m past the squad's line.
      const length = -front + 2;
      strip.position.set(this.laneX[k] ?? 0, 0.03, 2);
      strip.scale.set(STRIP_WIDTH, 1, length);
      const u = strip.material.uniforms;
      if (u.uTime) u.uTime.value = time;
      if (u.uLength) u.uLength.value = length;
      // Brighter the closer the charge.
      if (u.uUrgency) u.uUrgency.value = THREE.MathUtils.clamp(1 - -front / -WARN_FROM, 0, 1);
    });
  }
}

function createStripMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLength: { value: 10 }, uUrgency: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLength;
      uniform float uUrgency;
      varying vec2 vUv;
      void main() {
        // vUv.y: 0 at the squad end, 1 at the charger. Chevrons every 1.6 m race toward the squad.
        float meters = vUv.y * uLength;
        float across = abs(vUv.x - 0.5) * 2.0;
        float v = fract((meters + uTime * 9.0) / 1.6 - across * 0.35);
        float chevron = smoothstep(0.0, 0.08, v) * (1.0 - smoothstep(0.32, 0.42, v));
        float edge = smoothstep(1.0, 0.82, across);
        float fade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
        float pulse = 0.75 + 0.25 * sin(uTime * 12.0);
        float a = (0.18 + chevron * 0.6) * edge * fade * (0.45 + 0.55 * uUrgency) * pulse;
        gl_FragColor = vec4(vec3(1.0, 0.16, 0.08) * a, a);
      }`,
  });
}
