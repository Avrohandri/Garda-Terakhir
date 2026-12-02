import * as THREE from 'three';
import { PALETTE } from './palette';

/**
 * Primitive stand-in for one soldier (M0 only: shows scale and camera framing).
 * M1 replaces this with an InstancedMesh squad in a hex formation.
 */
export function createSoldierPlaceholder(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'soldierPlaceholder';

  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.27, 0.6, 4, 10),
    new THREE.MeshLambertMaterial({ color: PALETTE.squadBlue }),
  );
  body.position.y = 0.27 + 0.3 + 0.02;
  group.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 8),
    new THREE.MeshLambertMaterial({ color: PALETTE.skin }),
  );
  head.position.y = 1.32;
  group.add(head);

  const gun = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.09, 0.6),
    new THREE.MeshLambertMaterial({ color: PALETTE.gunMetal }),
  );
  gun.position.set(0.2, 0.95, -0.3);
  group.add(gun);

  // Cheap blob shadow instead of real-time shadow maps (mobile budget).
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 20),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  return group;
}
