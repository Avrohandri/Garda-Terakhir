import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmpDir = new THREE.Vector3();
const tmpMid = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();

/** Box of size (w, h, d) centered at (x, y, z). */
export function boxAt(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** Cylinder of radius `r` spanning from point `a` to point `b`. */
export function strut(a: THREE.Vector3, b: THREE.Vector3, r: number, radialSegments = 6): THREE.BufferGeometry {
  tmpDir.subVectors(b, a);
  const len = tmpDir.length();
  const g = new THREE.CylinderGeometry(r, r, len, radialSegments, 1);
  tmpQuat.setFromUnitVectors(UP, tmpDir.normalize());
  g.applyQuaternion(tmpQuat);
  tmpMid.addVectors(a, b).multiplyScalar(0.5);
  g.translate(tmpMid.x, tmpMid.y, tmpMid.z);
  return g;
}

/** Merges geometries into one (one draw call) and disposes the inputs. */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('merge: geometries have incompatible attributes');
  for (const p of parts) p.dispose();
  return merged;
}

/** Gives every vertex one color, so differently colored parts can share a draw call. */
export function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const color = new THREE.Color(hex);
  const count = geo.attributes.position?.count ?? 0;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}
