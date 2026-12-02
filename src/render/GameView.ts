import * as THREE from 'three';
import type { WorldState } from '../core/Game';
import type { Tuning } from '../data';
import { computeCameraPose, createCameraPose, fitVerticalFov } from '../logic/camera';
import { Bridge } from './bridge';
import { Environment } from './environment';
import { createSoldierPlaceholder } from './placeholders';

/** Draws the world state with three.js. Never mutates game state. */
export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private readonly bridge: Bridge;
  private readonly environment: Environment;
  private readonly squad: THREE.Group;
  private readonly pose = createCameraPose();
  private aspect = 9 / 16;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly container: HTMLElement,
    private readonly tuning: Tuning,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.info.autoReset = true;

    this.camera = new THREE.PerspectiveCamera(tuning.camera.fov, this.aspect, 0.5, 400);

    this.environment = new Environment(this.scene);
    this.bridge = new Bridge(tuning.world.roadWidth);
    this.scene.add(this.bridge.root);

    this.squad = createSoldierPlaceholder();
    this.scene.add(this.squad);

    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
  }

  /** Renders the state interpolated `alpha` of the way from the previous tick to the current one. */
  render(state: WorldState, alpha: number): void {
    const distance = state.prevDistance + (state.distance - state.prevDistance) * alpha;
    const squadX = state.prevSquadX + (state.squadX - state.prevSquadX) * alpha;

    this.bridge.update(distance);
    this.environment.update(distance);
    this.squad.position.x = squadX;

    this.updateCamera(squadX);
    this.renderer.render(this.scene, this.camera);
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
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.aspect = w / h;
    this.renderer.setSize(w, h, false);
  }
}
