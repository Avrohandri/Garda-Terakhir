import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Cartoon look (Dec 2026, user: "lebih kartunis, untuk remaja & anak-anak"):
 * - cel shading: MeshToonMaterial with one shared 3-step ramp, so light falls in
 *   flat bands instead of smooth PBR gradients;
 * - ink outlines: the "inverted hull" trick. A copy of the mesh, pushed out along
 *   smoothed normals and drawn back faces only in ink color, peeks out around the
 *   silhouette. Instanced outlines share the source's instance matrices, so they
 *   cost one extra draw call per mesh and no per-frame CPU work.
 */

/** Ink color shared with the UI (`--ink` in style.css). */
export const INK = 0x1b0e14;

/** Camera distance (m) at which an outline is exactly its nominal thickness. */
const REF_DISTANCE = 18;

let ramp: THREE.DataTexture | null = null;

/** Three flat light bands: shade, mid, lit. */
export function toonRamp(): THREE.DataTexture {
  if (ramp) return ramp;
  ramp = new THREE.DataTexture(new Uint8Array([120, 195, 255]), 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  return ramp;
}

/** Cel-shaded material with the shared ramp. */
export function toonMaterial(params: THREE.MeshToonMaterialParameters = {}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ gradientMap: toonRamp(), ...params });
}

/**
 * Outline detail tiers, switched by the quality governor:
 * 0 = always drawn (squad, boss, props), 1 = the horde (hundreds of ghosts, dropped first).
 */
export type OutlineTier = 0 | 1;

const outlines: { mesh: THREE.Mesh; tier: OutlineTier }[] = [];
const hulls = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const inks = new Map<number, THREE.MeshBasicMaterial>();

/** Position-only copy with shared vertices welded, so normals are smooth and hard edges don't crack the hull. */
function hullGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const cached = hulls.get(source);
  if (cached) return cached;
  const position = source.getAttribute('position');
  const bare = new THREE.BufferGeometry();
  bare.setAttribute('position', position.clone());
  if (source.index) bare.setIndex(source.index.clone());
  const hull = mergeVertices(bare, 1e-3);
  hull.computeVertexNormals();
  bare.dispose();
  hulls.set(source, hull);
  return hull;
}

/**
 * Ink material that pushes vertices `thickness` (model space) along the normal,
 * as seen from the gameplay camera (~18 m away). Farther things get a
 * proportionally thicker hull so the line keeps roughly the same width on screen.
 */
function inkMaterial(thickness: number): THREE.MeshBasicMaterial {
  const key = Math.round(thickness * 10000);
  const cached = inks.get(key);
  if (cached) return cached;
  const mat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uThickness = { value: thickness };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uThickness;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 inkView = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        #else
          vec4 inkView = modelViewMatrix * vec4(position, 1.0);
        #endif
        transformed += normalize(normal) * uThickness * clamp(-inkView.z / ${REF_DISTANCE.toFixed(1)}, 0.5, 2.6);`,
      );
  };
  mat.customProgramCacheKey = () => 'ink-outline';
  inks.set(key, mat);
  return mat;
}

/**
 * Gives `mesh` an ink outline as a child (hidden with it). Instanced meshes get an
 * instanced hull that reads the same instance matrices and instance count.
 */
export function addOutline(mesh: THREE.Mesh, thickness: number, tier: OutlineTier | null = 0): THREE.Mesh {
  const geo = hullGeometry(mesh.geometry);
  const mat = inkMaterial(thickness);
  let hull: THREE.Mesh;
  if (mesh instanceof THREE.InstancedMesh) {
    const source = mesh;
    const inst = new THREE.InstancedMesh(geo, mat, source.instanceMatrix.count);
    inst.instanceMatrix = source.instanceMatrix;
    inst.frustumCulled = false;
    inst.onBeforeRender = () => {
      inst.count = source.count;
    };
    hull = inst;
  } else {
    hull = new THREE.Mesh(geo, mat);
  }
  hull.name = 'outline';
  hull.castShadow = false;
  hull.receiveShadow = false;
  hull.raycast = () => undefined;
  mesh.add(hull);
  if (tier !== null) outlines.push({ mesh: hull, tier });
  return hull;
}

/** Outlines every mesh under `root` (skipping glowing ones and existing outlines). */
/** `tier` null = not switched by the quality governor (one-off renders such as portraits). */
export function outlineAll(root: THREE.Object3D, thickness: number, tier: OutlineTier | null = 0): void {
  const targets: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name === 'outline' || m.userData.noOutline) return;
    if (m.material instanceof THREE.MeshBasicMaterial) return; // glows, flames, labels
    targets.push(m);
  });
  for (const m of targets) addOutline(m, thickness, tier);
}

/**
 * Quality governor hook. The horde's hulls double its triangles (300 ghosts:
 * ~290k → ~460k), so they only stay at full quality (level 0); squad, boss and
 * props keep theirs through level 2; level 3 (the cheapest) drops them all.
 */
export function setOutlineQuality(level: number): void {
  for (const o of outlines) o.mesh.visible = o.tier === 1 ? level === 0 : level <= 2;
}
