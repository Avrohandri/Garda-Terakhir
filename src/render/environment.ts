import * as THREE from 'three';
import { positiveMod } from '../logic/treadmill';
import { blob, flat, merge, paint } from './geometry';
import { PALETTE } from './palette';

/** The water pattern repeats every WATER_PERIOD meters in Z, so it can scroll seamlessly. */
const WATER_PERIOD = 40;
const WATER_CELL = 4; // must divide WATER_PERIOD so vertices land on vertices after wrapping
const WATER_WIDTH = 360;
const WATER_LENGTH = 440;
export const WATER_Y = -7;

/**
 * Low golden-hour sun ahead-left of the camera: the squad and the horde are
 * backlit (warm rims, long shadows reaching toward the camera) — the
 * cinematic look. The sun disc in the sky sits in the same direction.
 */
const SUN_DIR = new THREE.Vector3(-0.42, 0.5, -0.76).normalize();
const SKY_SUN_DIR = new THREE.Vector3(-0.42, 0.16, -0.89).normalize();
/** Cool fill from behind the camera so faces turned toward us are not black. */
const FILL_DIR = new THREE.Vector3(0.35, 0.6, 0.7).normalize();

const DRY = {
  sun: 3.1,
  hemi: 0.9,
  fill: 0.7,
  fogNear: 70,
  fogFar: 230,
  fog: new THREE.Color(PALETTE.horizon),
  top: new THREE.Color(PALETTE.skyTop),
  sunGlow: new THREE.Color(0xfff0c8),
};
const WET = {
  sun: 0.55,
  hemi: 1.05,
  fill: 0.35,
  fogNear: 28,
  fogFar: 130,
  fog: new THREE.Color(0x6f7684),
  top: new THREE.Color(0x3e4352),
  sunGlow: new THREE.Color(0x000000),
};
/** Shadows are only needed around the squad and the next ~40 m of road. */
const SHADOW_TARGET = new THREE.Vector3(0, 0, -16);
const WHITE = new THREE.Color(0xffffff);
const WATER_SPECULAR = new THREE.Color(PALETTE.waterSpecular).multiplyScalar(0.55);

/**
 * Sky dome with sun glow, distant hills and clouds, animated flood water,
 * and the lights (one shadow-casting sun + sky/ground fill).
 */
export class Environment {
  readonly water: THREE.Mesh;
  readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly fill: THREE.DirectionalLight;
  private readonly fog: THREE.Fog;
  private readonly sky: THREE.ShaderMaterial;
  private readonly waterTime = { value: 0 };
  private readonly background: THREE.Color;

  constructor(scene: THREE.Scene, shadowMapSize: number) {
    this.background = new THREE.Color(PALETTE.horizon);
    scene.background = this.background;
    this.fog = new THREE.Fog(PALETTE.horizon, DRY.fogNear, DRY.fogFar);
    scene.fog = this.fog;
    const sky = createSky();
    this.sky = sky.material as THREE.ShaderMaterial;
    scene.add(sky);
    scene.add(createScenery());

    this.hemi = new THREE.HemisphereLight(0xffe2c4, 0x4f5470, DRY.hemi);
    scene.add(this.hemi);
    this.fill = new THREE.DirectionalLight(0xb9c4ff, DRY.fill);
    this.fill.position.copy(FILL_DIR).multiplyScalar(50);
    scene.add(this.fill);
    this.sun = new THREE.DirectionalLight(0xffc27a, DRY.sun);
    this.sun.position.copy(SHADOW_TARGET).addScaledVector(SUN_DIR, 60);
    this.sun.target.position.copy(SHADOW_TARGET);
    this.sun.castShadow = shadowMapSize > 0;
    const cam = this.sun.shadow.camera;
    cam.left = -16;
    cam.right = 16;
    cam.top = 28;
    cam.bottom = -26;
    cam.near = 20;
    cam.far = 110;
    this.sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    scene.add(this.sun, this.sun.target);

    this.water = createWater(this.waterTime);
    scene.add(this.water);
  }

  /**
   * Weather mood: `wet` 0 = golden hour … 1 = full storm; `flash` 0..1 = lightning.
   * Lerps lights, fog and sky; no allocation.
   */
  setMood(wet: number, flash: number): void {
    const k = Math.min(1, Math.max(0, wet));
    this.sun.intensity = DRY.sun + (WET.sun - DRY.sun) * k;
    this.hemi.intensity = DRY.hemi + (WET.hemi - DRY.hemi) * k + flash * 4;
    this.fill.intensity = DRY.fill + (WET.fill - DRY.fill) * k;
    this.fog.near = DRY.fogNear + (WET.fogNear - DRY.fogNear) * k;
    this.fog.far = DRY.fogFar + (WET.fogFar - DRY.fogFar) * k;
    this.fog.color.copy(DRY.fog).lerp(WET.fog, k).lerp(WHITE, flash * 0.5);
    this.background.copy(this.fog.color);
    const u = this.sky.uniforms;
    (u.top?.value as THREE.Color).copy(DRY.top).lerp(WET.top, k).lerp(WHITE, flash * 0.4);
    (u.horizon?.value as THREE.Color).copy(this.fog.color);
    (u.sunColor?.value as THREE.Color).copy(DRY.sunGlow).lerp(WET.sunGlow, k);
    // Rain dulls the sun glints on the water.
    const water = this.water.material as THREE.MeshPhongMaterial;
    water.specular.copy(WATER_SPECULAR).multiplyScalar(1 - 0.85 * k);
  }

  update(distance: number, time: number): void {
    this.water.position.z = positiveMod(distance, WATER_PERIOD);
    this.waterTime.value = time;
  }
}

/** Gradient dome: dusky violet overhead, warm peach at the horizon, a soft sun glow. */
function createSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(PALETTE.skyTop) },
      horizon: { value: new THREE.Color(PALETTE.horizon) },
      sunColor: { value: new THREE.Color(0xfff0c8) },
      sunDir: { value: SKY_SUN_DIR },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(horizon, top, pow(h, 0.55));
        float sun = max(dot(normalize(vDir), sunDir), 0.0);
        col += sunColor * (pow(sun, 8.0) * 0.35 + pow(sun, 120.0) * 0.9);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(380, 32, 16), mat);
  sky.name = 'sky';
  sky.renderOrder = -10;
  return sky;
}

/** Hazy hills on the horizon and a few sunlit clouds (static, far beyond the fog). */
function createScenery(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const haze = new THREE.Color(PALETTE.horizon);
  for (let k = 0; k < 18; k++) {
    const a = -Math.PI * 0.95 + (k / 17) * Math.PI * 0.9 - Math.PI * 0.025; // across the far half
    const r = 300 + (k % 3) * 25;
    const h = 22 + ((k * 37) % 5) * 9;
    const hill = new THREE.ConeGeometry(45 + (k % 4) * 12, h, 7, 1);
    hill.translate(Math.cos(a) * r, WATER_Y + h / 2 - 2, Math.sin(a) * r);
    const shade = new THREE.Color(0x8a7698).lerp(haze, 0.25 + (k % 3) * 0.15);
    parts.push(flat(paint(hill, shade.getHex())));
  }
  for (let k = 0; k < 9; k++) {
    const x = -220 + k * 55 + ((k * 31) % 20);
    const y = 55 + ((k * 13) % 4) * 14;
    const z = -300 - ((k * 47) % 60);
    for (let p = 0; p < 4; p++) {
      parts.push(flat(paint(blob(22 - p * 3, 7 - p, 12, x + p * 16 - 24, y + (p % 2) * 3, z, 8), p % 2 ? 0xffe6c8 : 0xffd2b0)));
    }
  }
  const mesh = new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  mesh.name = 'scenery';
  return mesh;
}

/**
 * Faceted flood water. Waves move in the vertex shader; flat shading derives
 * normals per pixel, so the facets glint as they move. Wave Z frequencies are
 * multiples of 2π / WATER_PERIOD, so the scrolling surface stays seamless.
 */
function createWater(time: { value: number }): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(WATER_WIDTH, WATER_LENGTH, WATER_WIDTH / WATER_CELL, WATER_LENGTH / WATER_CELL);
  geo.rotateX(-Math.PI / 2);
  // Front edge sits behind the camera; the far edge disappears into fog.
  geo.translate(0, 0, 60 - WATER_LENGTH / 2);

  const mat = new THREE.MeshPhongMaterial({
    color: PALETTE.water,
    specular: WATER_SPECULAR,
    shininess: 28,
    flatShading: true,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float k = 6.2831853 / ${WATER_PERIOD.toFixed(1)};
          float x = position.x;
          float z = position.z;
          transformed.y += 0.22 * sin(2.0 * k * z + 0.37 * x + uTime * 1.3)
                         + 0.14 * sin(4.0 * k * z - 0.61 * x + 1.3 + uTime * 2.1)
                         + 0.10 * sin(k * z + 0.23 * x + 2.1 - uTime * 0.8);
        }`,
      );
  };
  const water = new THREE.Mesh(geo, mat);
  water.name = 'water';
  water.position.y = WATER_Y;
  water.receiveShadow = false;
  return water;
}
