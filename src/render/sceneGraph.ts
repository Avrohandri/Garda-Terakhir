import * as THREE from 'three';

const updateMatrixWorld = THREE.Object3D.prototype.updateMatrixWorld;

/**
 * Skips `obj`'s matrix refresh while it (and so its whole subtree) is hidden.
 *
 * The view pools park their spare slots in the scene, hidden: barrels, gates and
 * bosses are ~360 of ~440 nodes, of which only a few dozen are on screen.
 * three.js still recomposes every one of those matrices each frame. Once a slot
 * is shown again, its own `updateMatrix` flags it dirty and the refresh cascades
 * to its children, so nothing is ever drawn with a stale matrix.
 */
export function skipMatricesWhileHidden(obj: THREE.Object3D): void {
  obj.updateMatrixWorld = function (this: THREE.Object3D, force?: boolean): void {
    if (this.visible) updateMatrixWorld.call(this, force);
  };
}
