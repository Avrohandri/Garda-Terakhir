import * as THREE from 'three';
import { uploadInstances } from './instancing';

let glowTex: THREE.Texture | null = null;

/** Soft radial falloff, white in the middle (tinted per sprite). */
function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  glowTex = new THREE.CanvasTexture(canvas);
  return glowTex;
}

/**
 * Camera-facing additive glow quads (muzzle flashes, tracer heads, sparks,
 * impact flashes). One draw call per instance pool; fill it each frame with
 * begin() → add() … → end().
 */
export class GlowSprites {
  readonly mesh: THREE.InstancedMesh;
  private count = 0;
  private readonly m = new THREE.Matrix4();
  private readonly color = new THREE.Color();

  constructor(readonly capacity: number) {
    const material = new THREE.ShaderMaterial({
      uniforms: { map: { value: glowTexture() }, opacity: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vColor;
        void main() {
          vec4 center = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          // Width and height scale apart, so a sprite can be stretched into a light streak.
          float sx = length(instanceMatrix[0].xyz);
          float sy = length(instanceMatrix[1].xyz);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 p = center.xyz + right * position.x * sx + up * position.y * sy;
          vUv = uv;
          vColor = instanceColor;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform float opacity;
        varying vec2 vUv;
        varying vec3 vColor;
        void main() {
          float a = texture2D(map, vUv).a * opacity;
          gl_FragColor = vec4(vColor * a, a);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.color.set(0xffffff));
    this.mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this.mesh.count = 0;
  }

  /** Fades the whole pool (e.g. lamp halos with the weather). */
  setOpacity(value: number): void {
    const u = (this.mesh.material as THREE.ShaderMaterial).uniforms.opacity;
    if (u) u.value = value;
    this.mesh.visible = value > 0.01;
  }

  begin(): void {
    this.count = 0;
  }

  /** `brightness` scales the color (additive, so dimmer = more transparent). */
  add(x: number, y: number, z: number, size: number, hex: number, brightness = 1, height = size): void {
    if (this.count >= this.capacity || size <= 0) return;
    // `height` ≠ size stretches the glow up the screen (light streaks).
    this.m.makeScale(size, height, 1).setPosition(x, y, z);
    this.mesh.setMatrixAt(this.count, this.m);
    this.mesh.setColorAt(this.count, this.color.setHex(hex).multiplyScalar(brightness));
    this.count++;
  }

  end(): void {
    this.mesh.count = this.count;
    uploadInstances(this.mesh.instanceMatrix, this.count);
    uploadInstances(this.mesh.instanceColor, this.count);
  }
}
