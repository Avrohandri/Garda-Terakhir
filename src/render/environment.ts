import * as THREE from 'three';
import { positiveMod } from '../logic/treadmill';
import { blob, flat, merge, paint } from './geometry';
import { PALETTE } from './palette';

const WATER_WIDTH = 360;
const WATER_LENGTH = 440;
export const WATER_Y = -7;
/** The water's scroll offset wraps here (keeps shader floats precise in endless sandbox runs). */
const WATER_SCROLL_WRAP = 4000;

/**
 * Low golden-hour sun ahead-left of the camera: the squad and the horde are
 * backlit (warm rims, long shadows reaching toward the camera) — the
 * cinematic look. The sun disc in the sky sits in the same direction.
 */
const SUN_DIR = new THREE.Vector3(-0.42, 0.5, -0.76).normalize();
const SKY_SUN_DIR = new THREE.Vector3(-0.42, 0.16, -0.89).normalize();
/** Cool fill from behind the camera so faces turned toward us are not black. */
const FILL_DIR = new THREE.Vector3(0.35, 0.6, 0.7).normalize();

interface Mood {
  sun: number;
  hemi: number;
  fill: number;
  fogNear: number;
  fogFar: number;
  fog: THREE.Color;
  top: THREE.Color;
  sunGlow: THREE.Color;
  sunColor: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  /** Water: brightness of the body and strength of the glitter path. */
  waterLight: number;
  glint: number;
}

const DRY: Mood = {
  sun: 2.7,
  hemi: 1.35,
  fill: 0.8,
  fogNear: 70,
  fogFar: 230,
  fog: new THREE.Color(PALETTE.horizon),
  top: new THREE.Color(PALETTE.skyTop),
  sunGlow: new THREE.Color(0xfff6d8),
  sunColor: new THREE.Color(0xffe2b0),
  hemiSky: new THREE.Color(0xe4f1ff),
  hemiGround: new THREE.Color(0x8a7a96),
  waterLight: 1,
  glint: 6,
};
const WET: Mood = {
  sun: 0.55,
  hemi: 1.05,
  fill: 0.35,
  fogNear: 28,
  fogFar: 130,
  fog: new THREE.Color(0x6f7684),
  top: new THREE.Color(0x3e4352),
  sunGlow: new THREE.Color(0x000000),
  sunColor: new THREE.Color(0xc9d2e0),
  hemiSky: new THREE.Color(0xd9dde6),
  hemiGround: new THREE.Color(0x4f5470),
  waterLight: 0.55,
  glint: 0.4,
};
/** Boss-fight night: violet-black sky, a blood-red moon where the sun was, cold moonlight. */
const NIGHT: Mood = {
  sun: 1.1,
  hemi: 0.75,
  fill: 0.55,
  fogNear: 40,
  fogFar: 170,
  fog: new THREE.Color(0x2a1d33),
  top: new THREE.Color(0x07060e),
  sunGlow: new THREE.Color(0xb3241a),
  sunColor: new THREE.Color(0x8ea4ff),
  hemiSky: new THREE.Color(0x7a6aa8),
  hemiGround: new THREE.Color(0x1e1a2c),
  waterLight: 0.35,
  glint: 2.5,
};
/** Storm at night. */
const WET_NIGHT: Mood = {
  ...NIGHT,
  sun: 0.4,
  hemi: 0.85,
  fill: 0.3,
  fogNear: 24,
  fogFar: 110,
  fog: new THREE.Color(0x1f1d26),
  top: new THREE.Color(0x0b0b10),
  sunGlow: new THREE.Color(0x000000),
  waterLight: 0.3,
  glint: 0.3,
};

/** Shadows are only needed around the squad and the next ~40 m of road. */
const SHADOW_TARGET = new THREE.Vector3(0, 0, -16);
const WHITE = new THREE.Color(0xffffff);
const WATER_SUN = new THREE.Color(PALETTE.waterSpecular);
const SCENERY_WET = new THREE.Color(0x8a8f9c);
const SCENERY_NIGHT = new THREE.Color(0x2d2442);

function cloneMood(m: Mood): Mood {
  return { ...m, fog: m.fog.clone(), top: m.top.clone(), sunGlow: m.sunGlow.clone(), sunColor: m.sunColor.clone(), hemiSky: m.hemiSky.clone(), hemiGround: m.hemiGround.clone() };
}

function lerpMood(out: Mood, a: Mood, b: Mood, t: number): Mood {
  const mix = (x: number, y: number): number => x + (y - x) * t;
  out.sun = mix(a.sun, b.sun);
  out.hemi = mix(a.hemi, b.hemi);
  out.fill = mix(a.fill, b.fill);
  out.fogNear = mix(a.fogNear, b.fogNear);
  out.fogFar = mix(a.fogFar, b.fogFar);
  out.waterLight = mix(a.waterLight, b.waterLight);
  out.glint = mix(a.glint, b.glint);
  out.fog.copy(a.fog).lerp(b.fog, t);
  out.top.copy(a.top).lerp(b.top, t);
  out.sunGlow.copy(a.sunGlow).lerp(b.sunGlow, t);
  out.sunColor.copy(a.sunColor).lerp(b.sunColor, t);
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
  out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
  return out;
}
/**
 * The deck shadow on the water: the sun (direction SUN_DIR) casts the 7 m-high
 * deck this far to the right, and the deck is about this wide.
 */
const DECK_SHADOW_X = (-SUN_DIR.x / SUN_DIR.y) * -WATER_Y;
const DECK_SHADOW_HALF = 5.4;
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
  private readonly waterUniforms = createWaterUniforms();
  /** Scratch moods (no allocation per frame). */
  private readonly dryMix = cloneMood(DRY);
  private readonly wetMix = cloneMood(WET);
  private readonly mood = cloneMood(DRY);
  private readonly background: THREE.Color;
  /** Tint of the unlit distant hills and clouds. */
  private readonly sceneryColor: THREE.Color;

  constructor(scene: THREE.Scene, shadowMapSize: number) {
    this.background = new THREE.Color(PALETTE.horizon);
    scene.background = this.background;
    this.fog = new THREE.Fog(PALETTE.horizon, DRY.fogNear, DRY.fogFar);
    scene.fog = this.fog;
    const sky = createSky();
    this.sky = sky.material as THREE.ShaderMaterial;
    scene.add(sky);
    const scenery = createScenery();
    this.sceneryColor = (scenery.material as THREE.MeshBasicMaterial).color;
    scene.add(scenery);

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

    this.water = createWater(this.waterUniforms);
    scene.add(this.water);
  }

  /**
   * Mood: `wet` 0 = dry … 1 = full storm; `flash` 0..1 = lightning;
   * `night` 0 = golden hour … 1 = boss-fight night. Lerps lights, fog, sky
   * and water; no allocation.
   */
  setMood(wet: number, flash: number, night = 0): void {
    const k = Math.min(1, Math.max(0, wet));
    const n = Math.min(1, Math.max(0, night));
    lerpMood(this.dryMix, DRY, NIGHT, n);
    lerpMood(this.wetMix, WET, WET_NIGHT, n);
    const m = lerpMood(this.mood, this.dryMix, this.wetMix, k);
    this.sun.intensity = m.sun;
    this.sun.color.copy(m.sunColor);
    this.hemi.intensity = m.hemi + flash * 4;
    this.hemi.color.copy(m.hemiSky);
    this.hemi.groundColor.copy(m.hemiGround);
    this.fill.intensity = m.fill;
    this.fog.near = m.fogNear;
    this.fog.far = m.fogFar;
    this.fog.color.copy(m.fog).lerp(WHITE, flash * 0.5);
    this.background.copy(this.fog.color);
    const u = this.sky.uniforms;
    (u.top?.value as THREE.Color).copy(m.top).lerp(WHITE, flash * 0.4);
    (u.horizon?.value as THREE.Color).copy(this.fog.color);
    (u.sunColor?.value as THREE.Color).copy(m.sunGlow);
    this.sceneryColor.copy(WHITE).lerp(SCENERY_WET, k * 0.6).lerp(SCENERY_NIGHT, n);
    // The water mirrors the same sky; rain dulls the glints and pocks the surface.
    const w = this.waterUniforms;
    w.uSkyTop.value.copy(u.top?.value as THREE.Color);
    w.uHorizon.value.copy(this.fog.color);
    w.uSunColor.value.copy(WATER_SUN).lerp(m.sunGlow, n);
    w.uGlint.value = m.glint;
    w.uWet.value = k;
    w.uLight.value = m.waterLight + flash * 0.8;
  }

  update(distance: number, time: number): void {
    this.waterUniforms.uScroll.value = positiveMod(distance, WATER_SCROLL_WRAP);
    this.waterUniforms.uTime.value = time;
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
        gl_Position.z = gl_Position.w; // on the far plane: only fills pixels nothing else covered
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
  // Drawn after the opaque scene, at the far plane: the depth test then skips
  // every pixel the road, hills or clouds already cover, instead of shading
  // the whole screen first and painting over most of it.
  sky.renderOrder = 3;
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

function createWaterUniforms() {
  return {
    uTime: { value: 0 },
    uScroll: { value: 0 },
    uWet: { value: 0 },
    uLight: { value: 1 },
    uGlint: { value: DRY.glint },
    uSkyTop: { value: new THREE.Color(PALETTE.skyTop) },
    uHorizon: { value: new THREE.Color(PALETTE.horizon) },
    uDeep: { value: new THREE.Color(PALETTE.waterDeep) },
    uShallow: { value: new THREE.Color(PALETTE.water) },
    uSunColor: { value: new THREE.Color(PALETTE.waterSpecular) },
    uSunDir: { value: SKY_SUN_DIR },
    uShadow: { value: new THREE.Vector2(DECK_SHADOW_X, DECK_SHADOW_HALF) },
  };
}

/**
 * Murky flood water, all in the fragment shader on a flat plane: wind waves
 * and fine ripples give per-pixel normals; the surface mirrors the sky by a
 * Fresnel term (dark and see-through below the camera, sky-coloured toward the
 * horizon), the low sun leaves a glittering path, the deck casts a soft shadow,
 * and rain adds expanding ring ripples. Waves live in world space and are
 * offset by the scroll distance, so the mesh never moves and never seams.
 */
function createWater(uniforms: ReturnType<typeof createWaterUniforms>): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(WATER_WIDTH, WATER_LENGTH, 8, 8);
  geo.rotateX(-Math.PI / 2);
  // Front edge sits behind the camera; the far edge disappears into fog.
  geo.translate(0, 0, 60 - WATER_LENGTH / 2);

  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform float uScroll;
      uniform float uWet;
      uniform float uLight;
      uniform float uGlint;
      uniform vec3 uSkyTop;
      uniform vec3 uHorizon;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec2 uShadow;
      varying vec3 vWorld;

      // One directional wave: adds its slope (dh/dx, dh/dz) and returns its height.
      float wave(vec2 p, vec2 dir, float freq, float amp, float speed, inout vec2 slope) {
        float ph = dot(p, dir) * freq + uTime * speed;
        slope += dir * (amp * freq * cos(ph));
        return amp * sin(ph);
      }

      float hash(vec2 c) {
        return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
      }

      // Expanding raindrop rings on a jittered grid: adds their slope.
      void rainRings(vec2 p, float scale, float rate, inout vec2 slope) {
        vec2 q = p * scale;
        vec2 cell = floor(q);
        float seed = hash(cell);
        vec2 center = cell + 0.25 + 0.5 * vec2(seed, hash(cell + 7.3));
        vec2 d = q - center;
        float r = length(d);
        float age = fract(uTime * rate + seed);
        float ring = r - age * 0.55;
        float band = exp(-ring * ring * 900.0) * (1.0 - age);
        slope += (d / max(r, 1e-3)) * band * 2.2 * cos(ring * 60.0);
      }

      void main() {
        // Water-space position: the world scrolls toward +Z.
        vec2 p = vec2(vWorld.x, vWorld.z - uScroll);
        vec2 slope = vec2(0.0);
        float h = 0.0;
        h += wave(p, normalize(vec2(0.35, 1.0)), 0.21, 0.30, 1.1, slope);
        h += wave(p, normalize(vec2(-0.6, 1.0)), 0.37, 0.16, 1.7, slope);
        h += wave(p, normalize(vec2(1.0, 0.25)), 0.53, 0.09, 2.3, slope);
        // Cross-chop so the reflection breaks into patches instead of stripes.
        h += wave(p, normalize(vec2(1.0, -0.7)), 0.83, 0.06, 2.9, slope);
        h += wave(p, normalize(vec2(-0.3, -1.0)), 1.21, 0.045, 3.4, slope);
        h += wave(p, normalize(vec2(-1.0, 0.15)), 0.67, 0.05, 2.6, slope);
        // Fine wind ripples (weaker in the distance to avoid shimmer).
        vec3 toEye = cameraPosition - vWorld;
        float dist = length(toEye);
        float near = 1.0 - smoothstep(25.0, 90.0, dist);
        vec2 fine = vec2(0.0);
        wave(p, normalize(vec2(0.8, 1.0)), 1.9, 0.035, 4.1, fine);
        wave(p, normalize(vec2(-1.0, 0.4)), 2.7, 0.025, 5.3, fine);
        wave(p, normalize(vec2(0.1, -1.0)), 3.9, 0.015, 6.7, fine);
        slope += fine * (0.4 + 0.6 * near);
        if (uWet > 0.05) {
          vec2 drops = vec2(0.0);
          rainRings(p, 0.9, 1.3, drops);
          rainRings(p + 17.0, 1.3, 1.7, drops);
          slope += drops * uWet * near;
        }
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 v = toEye / dist;

        // Fresnel (Schlick, water F0 = 0.02).
        float cosV = clamp(dot(n, v), 0.0, 1.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);

        // Reflected sky, with the warm glow around the sun.
        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 sky = mix(uHorizon, uSkyTop, pow(clamp(r.y, 0.0, 1.0), 0.55));
        float toSun = max(dot(r, uSunDir), 0.0);
        sky += uSunColor * pow(toSun, 8.0) * 0.3 * uGlint / 6.0;

        // Murky body: darker in the troughs, a little lighter on the crests.
        vec3 body = mix(uDeep, uShallow, clamp(0.45 + h * 0.9, 0.0, 1.0)) * uLight;
        // Soft shadow of the elevated road on the water.
        float shade = 1.0 - smoothstep(uShadow.y - 2.5, uShadow.y + 2.5, abs(vWorld.x - uShadow.x));
        body *= 1.0 - 0.45 * shade * (1.0 - uWet);

        vec3 col = mix(body, sky, fresnel);
        // Glitter path toward the low sun.
        float glint = pow(toSun, 900.0) * uGlint + pow(toSun, 120.0) * uGlint * 0.08;
        col += uSunColor * glint * (1.0 - shade * 0.9);

        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
  });
  Object.assign(mat.uniforms, uniforms);
  const water = new THREE.Mesh(geo, mat);
  water.name = 'water';
  // The flood shader is the costliest per pixel: draw it after the highway and
  // props so the depth test rejects the parts they cover.
  water.renderOrder = 2;
  water.position.y = WATER_Y;
  water.receiveShadow = false;
  return water;
}
