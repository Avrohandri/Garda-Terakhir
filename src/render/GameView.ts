import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Tuning } from '../data';
import { computeCameraPose, createCameraPose, fitVerticalFov } from '../logic/camera';
import { visibleSoldierCount } from '../logic/formation';
import { SquadLabel } from '../ui/SquadLabel';
import { Bridge } from './bridge';
import { BarrelView } from './BarrelView';
import { BulletView } from './BulletView';
import { Environment } from './environment';
import { GateView } from './GateView';
import { PALETTE } from './palette';
import { SquadView } from './SquadView';
import { ZombieView } from './ZombieView';

/** Height above the road where the N label is anchored (over the front row), meters. */
const LABEL_HEIGHT = 1.9;

/** Draws the world state with three.js. Never mutates game state. */
export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly squad: SquadView;
  readonly zombies: ZombieView;
  readonly bullets: BulletView;
  readonly gates: GateView;
  readonly barrels: BarrelView;

  private readonly bridge: Bridge;
  private readonly environment: Environment;
  private readonly label: SquadLabel;
  private readonly pose = createCameraPose();
  private readonly labelPoint = new THREE.Vector3();
  private aspect = 9 / 16;
  private width = 1;
  private height = 1;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly container: HTMLElement,
    uiRoot: HTMLElement,
    private readonly tuning: Tuning,
    barrelCapacity: number,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.info.autoReset = true;

    this.camera = new THREE.PerspectiveCamera(tuning.camera.fov, this.aspect, 0.5, 400);

    this.environment = new Environment(this.scene);
    this.bridge = new Bridge(tuning.world.roadWidth);
    this.scene.add(this.bridge.root);

    this.squad = new SquadView(tuning.squad.maxVisibleSoldiers);
    this.scene.add(this.squad.root);
    this.zombies = new ZombieView(tuning.combat.maxZombies);
    this.scene.add(this.zombies.root);
    this.bullets = new BulletView(tuning.combat.maxBullets);
    this.scene.add(this.bullets.mesh);
    this.gates = new GateView(tuning.gates.capacity);
    this.scene.add(this.gates.root);
    this.barrels = new BarrelView(barrelCapacity);
    this.scene.add(this.barrels.root);
    this.label = new SquadLabel(uiRoot);

    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
  }

  /**
   * Renders the state interpolated `alpha` of the way from the previous tick to
   * the current one. `realDt` drives purely cosmetic animations.
   */
  render(game: Game, alpha: number, realDt: number): void {
    const state = game.state;
    const distance = state.prevDistance + (state.distance - state.prevDistance) * alpha;
    const squadX = state.prevSquadX + (state.squadX - state.prevSquadX) * alpha;

    this.bridge.update(distance);
    this.environment.update(distance);
    const frozen = game.phase.state === 'Lose';
    this.squad.update(state, game.formation, squadX, frozen ? 0 : this.tuning.world.scrollSpeed, realDt);
    this.zombies.update(game, alpha, realDt);
    this.bullets.update(game, alpha);
    this.gates.update(game, alpha, realDt);
    this.barrels.update(game, alpha, squadX, realDt);
    this.applySkin(game);
    // Every view has read this frame's simulation events.
    game.events.clear();

    this.updateCamera(squadX);
    this.renderer.render(this.scene, this.camera);

    // Project the label anchor after the camera moved this frame.
    // Anchor above the front row so the label never hides the squad.
    const visible = visibleSoldierCount(state.squadCount, this.tuning.squad.maxVisibleSoldiers);
    let frontZ = 0;
    for (let i = 0; i < visible; i++) frontZ = Math.min(frontZ, game.formation[i]?.z ?? 0);
    this.labelPoint.set(squadX, LABEL_HEIGHT, frontZ).project(this.camera);
    const x = ((this.labelPoint.x + 1) / 2) * this.width;
    const y = ((1 - this.labelPoint.y) / 2) * this.height;
    this.label.update(x, y, state.squadCount, realDt);
  }

  private skin = '';

  /** Squad uniform follows the weapon tier (PRD 4.1: blue → tan → green). */
  private applySkin(game: Game): void {
    const skin = game.data.weapons[game.state.weaponId].skin;
    if (skin === this.skin) return;
    this.skin = skin;
    const hex = skin === 'green' ? PALETTE.skinGreen : skin === 'tan' ? PALETTE.skinTan : PALETTE.skinBlue;
    this.squad.uniformMaterial.color.setHex(hex);
  }

  private updateCamera(squadX: number): void {
    const cfg = this.tuning.camera;
    const p = computeCameraPose(this.pose, squadX, 0, cfg);
    this.camera.position.set(p.px, p.py, p.pz);
    this.camera.lookAt(p.tx, p.ty, p.tz);

    // Re-fit every frame so debug-GUI FOV tweaks apply immediately (cheap; only
    // rebuilds the projection when the value actually changes).
    const fov = fitVerticalFov(cfg.fov, cfg.referenceAspect, this.aspect);
    if (Math.abs(fov - this.camera.fov) > 1e-4 || this.camera.aspect !== this.aspect) {
      this.camera.fov = fov;
      this.camera.aspect = this.aspect;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }

  private resize(): void {
    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    this.aspect = this.width / this.height;
    this.renderer.setSize(this.width, this.height, false);
  }
}
