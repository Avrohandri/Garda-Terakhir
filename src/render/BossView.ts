import * as THREE from 'three';
import type { Game } from '../core/Game';
import { boxAt, merge, paint, strut } from './geometry';
import { PALETTE } from './palette';

const HIT_FLASH = 0.05;
const ATTACK_TIME = 0.45;
const DEATH_TIME = 1.1;
export const BOSS_HEIGHT = 5;

/** Buto Rawa: a mossy, horned swamp ogre built from primitives. */
export class BossView {
  readonly root = new THREE.Group();
  private readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0x000000 });
  private readonly arms: THREE.Mesh[] = [];
  private readonly legs: THREE.Mesh[] = [];
  private wasActive = false;
  private deathT = DEATH_TIME;

  constructor() {
    this.root.name = 'boss';
    this.root.visible = false;
    this.root.add(new THREE.Mesh(createBody(), this.material));
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(createArm(side > 0), this.material);
      arm.position.set(side * 1.4, 3.2, 0);
      const leg = new THREE.Mesh(merge([
        paint(boxAt(0.75, 1.3, 0.8, 0, -0.6, 0), PALETTE.ogreSkin),
        paint(boxAt(0.85, 0.3, 1.2, 0, -1.15, 0.2), PALETTE.ogreMoss),
      ]), this.material);
      leg.position.set(side * 0.6, 1.3, 0);
      this.arms.push(arm);
      this.legs.push(leg);
    }
    this.root.add(...this.arms, ...this.legs);
    this.root.traverse((o) => (o.castShadow = true));
  }

  update(game: Game, alpha: number, dt: number): void {
    const b = game.boss;
    const time = game.state.time;
    if (b.active) {
      this.root.visible = true;
      this.root.position.set(b.prevX + (b.x - b.prevX) * alpha, 0, b.prevZ + (b.z - b.prevZ) * alpha);
      this.root.rotation.set(0, 0, Math.sin(time * 4) * 0.05);
      this.root.scale.setScalar(1);
      // Hits are nearly continuous, so the flash pulses instead of washing the boss out.
      if (time - b.lastHit < HIT_FLASH && (time * 7) % 1 < 0.35) this.material.emissive.setScalar(0.12);
      else this.material.emissive.setHex(b.enraged ? 0x5a1605 : 0);

      const stride = Math.sin(time * 6) * 0.45;
      const blow = b.lastAttack < 0 ? 1 : Math.min(1, (time - b.lastAttack) / ATTACK_TIME);
      const raise = -2.4 * (1 - blow); // both arms slam down after a blow
      this.arms.forEach((arm, i) => (arm.rotation.x = raise + (i ? -stride : stride) * 0.6));
      this.legs.forEach((leg, i) => (leg.rotation.x = i ? stride : -stride));
    } else if (this.wasActive && game.phase.state === 'Win') {
      this.deathT = 0;
      this.material.emissive.setHex(0);
    } else if (this.deathT < DEATH_TIME && game.phase.state === 'Win') {
      this.deathT += dt;
      const k = Math.min(1, this.deathT / DEATH_TIME);
      this.root.rotation.x = -1.5 * Math.min(1, k * 1.6) ** 2; // falls away from the squad
      this.root.position.y = -0.8 * k * k;
    } else if (game.phase.state !== 'Win') {
      this.root.visible = false;
      this.deathT = DEATH_TIME;
    }
    this.wasActive = b.active;
  }
}

function ball(r: number, x: number, y: number, z: number, hex: number, sy = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 16, 12);
  g.scale(1, sy, 1);
  g.translate(x, y, z);
  return paint(g, hex);
}

function createBody(): THREE.BufferGeometry {
  const parts = [
    ball(1.4, 0, 2.5, 0, PALETTE.ogreSkin, 0.95),
    ball(1.1, 0, 2.25, 0.5, PALETTE.ogreBelly, 0.9),
    ball(0.8, 0, 4, 0.35, PALETTE.ogreSkin, 0.9),
    paint(boxAt(1.1, 0.35, 0.5, 0, 3.65, 0.9), PALETTE.ogreBelly), // jaw
    paint(boxAt(2.3, 0.5, 2.1, 0, 1.4, 0.1), PALETTE.ogreCloth),
    paint(boxAt(0.8, 0.9, 0.2, 0, 1, 1.15), PALETTE.ogreCloth),
    ball(0.75, 0, 3.6, -0.75, PALETTE.ogreMoss, 0.7),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      ball(0.62, side * 1.2, 3.45, -0.05, PALETTE.ogreMoss, 0.65),
      ball(0.17, side * 0.32, 4.15, 1.0, PALETTE.ogreEye),
      paint(strut(new THREE.Vector3(side * 0.5, 4.4, 0.3), new THREE.Vector3(side * 1.15, 4.8, 0.3), 0.18), PALETTE.ogreHorn),
      paint(strut(new THREE.Vector3(side * 1.12, 4.7, 0.3), new THREE.Vector3(side * 1.2, 5.4, 0.35), 0.12), PALETTE.ogreHorn),
      paint(strut(new THREE.Vector3(side * 0.4, 3.75, 1.15), new THREE.Vector3(side * 0.45, 4.1, 1.25), 0.08), PALETTE.ogreHorn),
    );
  }
  return merge(parts);
}

/** Arm hanging from its shoulder; the right hand drags a tree trunk. */
function createArm(withClub: boolean): THREE.BufferGeometry {
  const parts = [
    paint(strut(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.15, -1.9, 0.35), 0.38, 8), PALETTE.ogreSkin),
    ball(0.5, 0.15, -2, 0.4, PALETTE.ogreSkin),
  ];
  if (withClub) {
    parts.push(paint(strut(new THREE.Vector3(0.2, -2, 0), new THREE.Vector3(0.5, -1.7, 2.3), 0.3, 7), PALETTE.wood));
  }
  return merge(parts);
}
