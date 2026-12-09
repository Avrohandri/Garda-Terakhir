import * as THREE from 'three';

/**
 * Procedural Indonesian cloth patterns, drawn in the fragment shader from the
 * model-space position (no textures, no UVs, no extra draw calls):
 * - lurik: the woven stripes of a Javanese sorjan shirt, on a tinted material;
 * - batik parang: diagonal wave bands, on painted parts tagged with `motif()`.
 * Lines are anti-aliased with fwidth so they stay calm on small, far figures.
 */

/** Motif id per vertex: 0 = plain, 1 = batik parang. */
export const MOTIF_NONE = 0;
export const MOTIF_PARANG = 1;

/** Tags a geometry with a motif id (every part of one merge needs the attribute). */
export function motif(geo: THREE.BufferGeometry, id: number): THREE.BufferGeometry {
  const count = geo.attributes.position?.count ?? 0;
  geo.setAttribute('motif', new THREE.BufferAttribute(new Float32Array(count).fill(id), 1));
  return geo;
}

const VERTEX_PARS = /* glsl */ `
attribute float motif;
varying float vMotif;
varying vec3 vLocal;
`;

/** Painted material: parts tagged MOTIF_PARANG get cream parang bands over their (soga brown) vertex color. */
export function withBatik(material: THREE.MeshStandardMaterial, cream: number): THREE.MeshStandardMaterial {
  const creamColor = new THREE.Color(cream);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCream = { value: creamColor };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMotif = motif;\nvLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCream;\nvarying float vMotif;\nvarying vec3 vLocal;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        if (vMotif > 0.5) {
          // Parang: diagonal bands with a wavy cream edge and a row of dots between them.
          float d = (vLocal.x - vLocal.y + vLocal.z) * 9.0;
          float wave = 0.12 * sin((vLocal.x + vLocal.y + vLocal.z) * 60.0);
          float f = fract(d + wave);
          float aa = fwidth(d) * 1.2 + 0.02;
          float edge = smoothstep(0.0, aa, f) * (1.0 - smoothstep(0.16 - aa, 0.16, f));
          float dots = 1.0 - smoothstep(0.08 - aa, 0.08, length(vec2(f - 0.58, fract((vLocal.x + vLocal.y - vLocal.z) * 14.0) - 0.5) * vec2(1.0, 0.6)));
          diffuseColor.rgb = mix(diffuseColor.rgb, uCream, clamp(edge + dots * 0.85, 0.0, 1.0));
        }`,
      );
  };
  material.customProgramCacheKey = () => 'batik';
  return material;
}

/** Tinted material: thin darker lurik stripes running down the cloth. */
export function withLurik(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          // Two stripe widths, like hand-woven lurik.
          float s = (vLocal.x + vLocal.z * 0.35) * 14.0;
          float aa = fwidth(s) + 0.02;
          float g = abs(fract(s) - 0.5);
          float wide = smoothstep(0.36 - aa, 0.36 + aa, g);
          float thin = 1.0 - smoothstep(0.06, 0.06 + aa, abs(fract(s * 0.5 + 0.25) - 0.5));
          diffuseColor.rgb *= 1.0 - 0.32 * wide - 0.18 * thin;
        }`,
      );
  };
  material.customProgramCacheKey = () => 'lurik';
  return material;
}
