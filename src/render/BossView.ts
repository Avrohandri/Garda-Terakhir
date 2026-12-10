import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { EnemyId } from '../data';
import { outlineAll, toonMaterial } from './toon';
import { createGhostBody, createGhostLeg, GHOST_LOOKS, ghostPose, type GhostLook } from './ghosts';

const HIT_FLASH = 0.05;
const ATTACK_TIME = 0.45;
const DEATH_TIME = 1.1;
/** Every giant stands about this tall (m). */
const GIANT_HEIGHT = 5.2;

interface Giant {
  look: GhostLook;
  root: THREE.Group;
  legs: THREE.Mesh[];
  scale: number;
}

/**
 * The boss: a giant version of one of the six ghosts (enemies.bosses), a new
 * one every level. Same models as the horde, scaled up, moving slower,
 * lunging forward on each blow.
 */
export class BossView {
  readonly root = new THREE.Group();
  private readonly solid = toonMaterial({ vertexColors: true, emissive: 0x000000 });
  private readonly fire = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private readonly giants = new Map<EnemyId, Giant>();
  private current: Giant | null = null;
  private wasActive = false;
  private deathT = DEATH_TIME;
  private readonly pose = { y: 0, pitch: 0, yaw: 0, roll: 0, squash: 1, stride: 0 };

  constructor(ids: readonly EnemyId[]) {
    this.root.name = 'boss';
    this.root.visible = false;
    for (const id of ids) {
      const look = GHOST_LOOKS[id];
      const mat = look.glow ? this.fire : this.solid;
      const scale = GIANT_HEIGHT / look.height;
      const root = new THREE.Group();
      root.add(new THREE.Mesh(createGhostBody(id), mat));
      const legs: THREE.Mesh[] = [];
      for (const side of [-1, 1]) {
        const geo = createGhostLeg(id);
        if (!geo) break;
        const leg = new THREE.Mesh(geo, mat);
        leg.position.set(side * look.hipX, look.hipY, 0);
        legs.push(leg);
      }
      if (legs.length) root.add(...legs);
      root.scale.setScalar(scale);
      root.visible = false;
      root.traverse((o) => (o.castShadow = true));
      // A bolder line than the horde's (~10 cm once scaled up), in model space.
      outlineAll(root, 0.1 / scale);
      this.root.add(root);
      this.giants.set(id, { look, root, legs, scale });
    }
  }

  /** Height of the current boss's head, for the HP bar. */
  get height(): number {
    return GIANT_HEIGHT;
  }

  update(game: Game, alpha: number, dt: number): void {
    const b = game.boss;
    const time = game.state.time;
    if (b.active) {
      const id = game.data.enemies.bosses[b.kind]?.id ?? 'genderuwo';
      const giant = this.giants.get(id) ?? null;
      if (giant !== this.current) {
        if (this.current) this.current.root.visible = false;
        this.current = giant;
        if (giant) giant.root.visible = true;
      }
      if (!giant) return;
      this.root.visible = true;
      const pose = this.pose;
      ghostPose(giant.look.motion, time, 0.37, pose, 0.55);
      // Each blow: rear back, then lunge at the squad.
      const blow = b.lastAttack < 0 ? 1 : Math.min(1, (time - b.lastAttack) / ATTACK_TIME);
      const lunge = Math.sin(Math.PI * blow) * (1 - blow * 0.4);
      const g = giant.root;
      g.position.set(0, pose.y * giant.scale * 0.6, lunge * 1.4);
      g.rotation.set(pose.pitch * 0.6 + lunge * 0.35, 0, pose.roll * 0.6);
      g.scale.set(giant.scale, giant.scale * pose.squash, giant.scale);
      giant.legs.forEach((leg, i) => (leg.rotation.x = (i ? -1 : 1) * pose.stride));
      this.root.position.set(b.prevX + (b.x - b.prevX) * alpha, 0, b.prevZ + (b.z - b.prevZ) * alpha);
      this.root.rotation.set(0, 0, 0);
      // Hits are nearly continuous, so the flash pulses instead of washing the boss out.
      const flash = time - b.lastHit < HIT_FLASH && (time * 7) % 1 < 0.35;
      if (flash) this.solid.emissive.setHex(0x3a140a); // dark red, so dark fur stays dark
      else this.solid.emissive.setHex(b.enraged ? 0x5a1605 : 0);
      this.fire.color.setScalar(flash ? 1.5 : 1);
    } else if (this.wasActive && game.phase.state === 'Win') {
      this.deathT = 0;
      this.solid.emissive.setHex(0);
      this.fire.color.setScalar(1);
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
