import * as THREE from 'three';
import type { EnemyId } from '../data';
import { ENEMY_KINDS } from '../entities/Zombies';
import { createGhostStatue, GHOST_LOOKS } from './ghosts';
import { PALETTE } from './palette';
import { outlineAll, toonMaterial } from './toon';
import { createGuardModel } from './SquadView';

/**
 * 2D portraits for the menus, rendered once from the real 3D models into
 * transparent PNG data URLs (no image files to ship). A small throwaway
 * WebGL context is used, then released.
 */
export type PortraitId = EnemyId | 'guard' | 'guardAmber' | 'guardViolet';

const SIZE = 512;
/** The portrait camera is close (~5 m), so the ink line is set bolder than in game to read at menu size. */
const PORTRAIT_OUTLINE = 0.08;
let cache: Record<PortraitId, string> | null = null;

export function getPortraits(): Record<PortraitId, string> {
  cache ??= renderPortraits();
  return cache;
}

function renderPortraits(): Record<PortraitId, string> {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x5a4a66, 1.1));
  const key = new THREE.DirectionalLight(0xffd9a8, 2.6);
  key.position.set(2.5, 3.5, 4);
  const rim = new THREE.DirectionalLight(0x9fd8ff, 2.2);
  rim.position.set(-3, 2.5, -3);
  scene.add(key, rim);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);

  const out = {} as Record<PortraitId, string>;
  const shoot = (id: PortraitId, object: THREE.Object3D, height: number, turn: number): void => {
    object.rotation.y = turn;
    scene.add(object);
    // Frame the whole figure, a little from above, with room for the shadowed feet.
    const mid = height * 0.52;
    const dist = (height * 0.62) / Math.tan(THREE.MathUtils.degToRad(14));
    camera.position.set(0, mid + height * 0.12, dist);
    camera.lookAt(0, mid, 0);
    renderer.render(scene, camera);
    out[id] = canvas.toDataURL('image/png');
    scene.remove(object);
  };

  const solid = toonMaterial({ vertexColors: true });
  const fire = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  for (const id of ENEMY_KINDS) {
    const look = GHOST_LOOKS[id];
    const mesh = new THREE.Mesh(createGhostStatue(id), look.glow ? fire : solid);
    const lift = look.motion === 'float' ? 0.25 : 0;
    mesh.position.y = lift;
    if (!look.glow) outlineAll(mesh, PORTRAIT_OUTLINE, false);
    shoot(id, mesh, look.height + lift, -0.45);
    mesh.geometry.dispose();
  }
  // The guard faces −Z (down the road): turn him toward the camera, three-quarter view.
  const guards: [PortraitId, number][] = [
    ['guard', PALETTE.tierTeal],
    ['guardAmber', PALETTE.tierAmber],
    ['guardViolet', PALETTE.tierViolet],
  ];
  for (const [id, color] of guards) {
    const guard = createGuardModel(color, PORTRAIT_OUTLINE);
    shoot(id, guard, 1.9, Math.PI + 0.55);
    guard.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }

  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}
