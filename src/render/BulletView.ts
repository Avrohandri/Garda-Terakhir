import * as THREE from 'three';
import type { Game } from '../core/Game';
import { GlowSprites } from './GlowSprites';
import { PALETTE } from './palette';

const TRACER_LENGTH = 1.4;

/** Yellow tracer streaks for every live bullet: one unlit InstancedMesh. */
export class BulletView {
  readonly mesh: THREE.InstancedMesh;
  /** Glowing bullet heads. */
  readonly glow: GlowSprites;
  private readonly m = new THREE.Matrix4();
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly trail = new THREE.Vector3(1, 1, 1);

  constructor(capacity: number) {
    const geo = new THREE.BoxGeometry(0.06, 0.06, TRACER_LENGTH);
    // Pivot at the head of the tracer (local −Z = flight direction), so the
    // streak trails behind the bullet toward local +Z.
    geo.translate(0, 0, TRACER_LENGTH / 2);
    const mat = new THREE.MeshBasicMaterial({ color: PALETTE.tracer, fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.name = 'bullets';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.glow = new GlowSprites(capacity);
    this.mesh.add(this.glow.mesh);
  }

  update(game: Game, alpha: number): void {
    const b = game.bullets;
    const y = game.tuning.combat.muzzleHeight;
    const speed = game.tuning.combat.bulletSpeed;
    let drawn = 0;
    this.glow.begin();
    const live = game.phase.state === 'Playing' || game.phase.state === 'BossFight';
    for (let i = 0; live && i < b.highWater; i++) {
      if (b.alive[i] !== 1) continue;
      const x = (b.prevX[i] ?? 0) + ((b.x[i] ?? 0) - (b.prevX[i] ?? 0)) * alpha;
      const z = (b.prevZ[i] ?? 0) + ((b.z[i] ?? 0) - (b.prevZ[i] ?? 0)) * alpha;
      // Local −Z of the tracer points along the flight direction.
      const yaw = Math.atan2(-(b.dx[i] ?? 0), -(b.dz[i] ?? -1));
      this.quat.setFromAxisAngle(this.up, yaw);
      this.pos.set(x, y, z);
      // A fresh bullet's streak only reaches back to the muzzle, never behind the shooter.
      this.trail.z = Math.min(1, ((b.age[i] ?? 0) * speed + 0.15) / TRACER_LENGTH);
      this.m.compose(this.pos, this.quat, this.trail);
      this.mesh.setMatrixAt(drawn++, this.m);
      this.glow.add(x, y, z, 0.42, 0xff9a3a, 0.7);
    }
    this.glow.end();
    this.mesh.count = drawn;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
