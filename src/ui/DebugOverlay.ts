import GUI from 'lil-gui';
import type { Game } from '../core/Game';
import type { GameView } from '../render/GameView';

export interface PerfSample {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
}

declare global {
  interface Window {
    /** Debug-only handles for inspecting the running game from the console. */
    __garda?: { game: Game; view: GameView; perf: PerfSample };
  }
}

/**
 * Debug-only overlay: FPS / draw calls / triangles readout plus a lil-gui
 * panel for runtime tuning. Loaded lazily, only with `?debug` or in dev mode.
 */
export class DebugOverlay {
  private readonly stats: HTMLDivElement;
  private readonly perf: PerfSample = { fps: 0, frameMs: 0, drawCalls: 0, triangles: 0 };
  private frames = 0;
  private elapsed = 0;

  constructor(container: HTMLElement, game: Game, private readonly view: GameView) {
    this.stats = document.createElement('div');
    this.stats.className = 'debug-stats';
    container.appendChild(this.stats);

    window.__garda = { game, view, perf: this.perf };

    const gui = new GUI({ title: 'Debug (M0)' });
    if (window.innerWidth < 700) gui.close();

    const world = gui.addFolder('World');
    world.add(game.tuning.world, 'scrollSpeed', 0, 20, 0.5).name('scrollSpeed (m/s)');
    world.add(game.state, 'paused');

    const squad = gui.addFolder('Squad (preview)');
    const half = game.tuning.world.roadWidth / 2;
    squad.add(game.state, 'squadX', -half, half, 0.05).name('squad X (m)').listen();

    const cam = gui.addFolder('Camera');
    cam.add(game.tuning.camera, 'fov', 25, 90, 1);
    cam.add(game.tuning.camera, 'height', 2, 40, 0.5);
    cam.add(game.tuning.camera, 'distanceBehind', 0, 40, 0.5);
    cam.add(game.tuning.camera, 'lookAhead', -10, 40, 0.5);
    cam.add(game.tuning.camera, 'followX', 0, 1, 0.05);
    cam.close();
  }

  /** Call once per animation frame with the real frame delta in seconds. */
  frame(realDt: number): void {
    this.frames++;
    this.elapsed += realDt;
    if (this.elapsed < 0.5) return;

    const info = this.view.renderer.info.render;
    this.perf.fps = this.frames / this.elapsed;
    this.perf.frameMs = (this.elapsed / this.frames) * 1000;
    this.perf.drawCalls = info.calls;
    this.perf.triangles = info.triangles;
    this.stats.textContent =
      `${this.perf.fps.toFixed(0)} fps  ${this.perf.frameMs.toFixed(1)} ms\n` +
      `${this.perf.drawCalls} draw  ${(this.perf.triangles / 1000).toFixed(1)}k tris`;
    this.frames = 0;
    this.elapsed = 0;
  }
}
