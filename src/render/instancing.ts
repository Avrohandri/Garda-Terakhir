import type * as THREE from 'three';

type Range = { start: number; count: number };
const ranges = new WeakMap<THREE.BufferAttribute, Range>();

/**
 * Queues the first `count` instances of an instanced attribute for upload.
 *
 * Instanced buffers are sized for the worst case (450 ghosts, 600 bullets, …)
 * but usually hold far fewer live instances. Plain `needsUpdate` re-sends the
 * whole buffer every frame (~30 MB/s in a busy level); an update range sends
 * only the live part (~5 MB/s). Three.js clears the ranges after each upload, so
 * this is called every frame the data changes. The range object is reused so
 * the per-frame path stays allocation-free. `count` 0 uploads nothing (the mesh
 * draws nothing either).
 */
export function uploadInstances(attr: THREE.BufferAttribute | null | undefined, count: number): void {
  if (!attr || count <= 0) return;
  let range = ranges.get(attr);
  if (!range) {
    range = { start: 0, count: 0 };
    ranges.set(attr, range);
  }
  range.count = Math.min(count, attr.count) * attr.itemSize;
  attr.updateRanges.length = 0;
  attr.updateRanges.push(range);
  attr.needsUpdate = true;
}
