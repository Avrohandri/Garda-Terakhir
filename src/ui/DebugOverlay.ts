import GUI from 'lil-gui';
import type { Game } from '../core/Game';
import type { GameView } from '../render/GameView';
import { spawnBarrel } from '../systems/BarrelSystem';
import { spawnGatePair, spawnSingleGate } from '../systems/GateSystem';
import { spawnHorde } from '../systems/SpawnSystem';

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

  constructor(
    container: HTMLElement,
    private readonly game: Game,
    private readonly view: GameView,
    levelCount: number,
    playLevel: (id: number) => void,
  ) {
    this.stats = document.createElement('div');
    this.stats.className = 'debug-stats';
    container.appendChild(this.stats);

    window.__garda = { game, view, perf: this.perf };

    const gui = new GUI({ title: 'Debug' });
    gui.domElement.style.top = '60px'; // below the HUD
    if (window.innerWidth < 700) gui.close();

    const ids = Array.from({ length: levelCount }, (_, i) => i + 1);
    gui.add(game.state, 'level', ids).listen().onChange(playLevel);

    const world = gui.addFolder('World');
    const weather = { rain: 'random' };
    world
      .add(weather, 'rain', ['random', 'on', 'off'])
      .name('rain')
      .onChange((v: string) => view.weather.force(v === 'random' ? null : v === 'on'));
    world.add(game.tuning.world, 'scrollSpeed', 0, 20, 0.5).name('scrollSpeed (m/s)');
    world.add(game.state, 'paused').listen();

    const squad = gui.addFolder('Squad');
    const max = game.tuning.squad.maxSoldiers;
    const setN = (n: number): void => {
      game.state.squadCount = Math.max(1, Math.min(max, Math.floor(n)));
    };
    squad.add(game.state, 'squadCount', 1, max, 1).name('N (soldiers)').listen();
    const ops = {
      plus5: () => setN(game.state.squadCount + 5),
      minus3: () => setN(game.state.squadCount - 3),
      times2: () => setN(game.state.squadCount * 2),
      div2: () => setN(game.state.squadCount / 2),
      reset: () => setN(1),
    };
    squad.add(ops, 'plus5').name('+5');
    squad.add(ops, 'minus3').name('−3');
    squad.add(ops, 'times2').name('×2');
    squad.add(ops, 'div2').name('÷2');
    squad.add(ops, 'reset').name('reset N = 1');
    squad.add(game.tuning.input, 'dragSensitivity', 0.3, 3, 0.1);
    squad.add(game.tuning.input, 'lerpPerSecond', 1, 40, 1).name('lerp /s');
    squad.add(game.tuning.input, 'keyboardSpeed', 1, 20, 0.5).name('keyboard m/s');

    const combat = gui.addFolder('Combat');
    combat.add(game.state, 'weaponId', Object.keys(game.data.weapons)).name('weapon').listen();
    combat.add(game.state, 'dmgMult', 0, 5, 0.1).name('dmg ×').listen();
    combat.add(game.state, 'rateMult', 0.2, 5, 0.1).name('rate ×').listen();
    const actions = {
      spawn50: () => spawnHorde(game, 'pocong', 50, 0, -42, 5, 1.0),
      spawn12: () => spawnHorde(game, 'pocong', 12, game.tuning.world.lanes[0] ?? -3, -42, 4),
      restart: () => game.restart(),
      gatePair: () =>
        spawnGatePair(
          game,
          -45,
          { kind: 'squad', op: 'add', value: 5 },
          { kind: 'squad', op: 'add', value: -5 },
        ),
      gateMulDiv: () =>
        spawnGatePair(game, -45, { kind: 'squad', op: 'mul', value: 2 }, { kind: 'squad', op: 'div', value: 2 }),
      gatePower: () =>
        spawnGatePair(game, -45, { kind: 'power', op: 'dmg', value: 20 }, { kind: 'power', op: 'rate', value: 1.5 }),
      barrelRow: () => {
        spawnBarrel(game, -3, -45, { kind: 'barrel', hp: 40, rewards: [{ type: 'weapon', id: 'smg' }] });
        spawnBarrel(game, 3, -45, { kind: 'barrel', hp: 60, rewards: [{ type: 'soldiers', value: 4 }] });
      },
      rewardStack: () =>
        spawnBarrel(game, -2.6, -45, {
          kind: 'stack',
          hp: 400,
          rewards: [
            { type: 'weapon', id: 'smg' },
            { type: 'soldiers', value: 6 },
            { type: 'weapon', id: 'rifle' },
          ],
        }),
      powerBarrel: () =>
        spawnBarrel(game, 0, -45, { kind: 'barrel', hp: 50, rewards: [{ type: 'power', op: 'rate', value: 1.2 }] }),
      barricade: () => spawnBarrel(game, 0, -45, { kind: 'barricade', hp: 150, rewards: [] }),
      gateSingle: () =>
        spawnSingleGate(game, -45, game.tuning.world.lanes[2] ?? 3, { kind: 'squad', op: 'add', value: -10 }),
    };
    combat.add(actions, 'spawn50').name('spawn 50 Pocong (block)');
    combat.add(actions, 'spawn12').name('spawn 12 Pocong (left)');
    combat.add(game.tuning.sandbox, 'enabled').name('random hordes');
    combat.add(game.tuning.sandbox, 'hordeInterval', 1, 15, 0.5).name('horde every (s)');
    combat.add(actions, 'restart').name('restart run');

    const gates = gui.addFolder('Gates');
    gates.add(actions, 'gatePair').name('pair +5 | −5');
    gates.add(actions, 'gateMulDiv').name('pair ×2 | ÷2');
    gates.add(actions, 'gatePower').name('pair +20% DMG | ×1.5 RATE');
    gates.add(actions, 'gateSingle').name('single −10 (right)');
    gates.add(game.tuning.sandbox, 'gateChance', 0, 1, 0.05).name('random gate share');

    const barrels = gui.addFolder('Barrels');
    barrels.add(actions, 'barrelRow').name('row: SMG (40) | +4 (60)');
    barrels.add(actions, 'rewardStack').name('Reward Stack 400 (3 rewards)');
    barrels.add(actions, 'powerBarrel').name('Power barrel ×1.2 RATE');
    barrels.add(actions, 'barricade').name('Barricade 150');
    barrels.add(game.tuning.sandbox, 'barrelChance', 0, 1, 0.05).name('random barrel share');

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
    const g = this.game;
    this.stats.textContent =
      `${this.perf.fps.toFixed(0)} fps  ${this.perf.frameMs.toFixed(1)} ms\n` +
      `${this.perf.drawCalls} draw  ${(this.perf.triangles / 1000).toFixed(1)}k tris  q${this.view.quality.level}\n` +
      `${g.zombies.liveCount} zombie  ${g.bullets.liveCount} bullet  ${g.gates.liveCount} gate\n` +
      `${g.state.weaponId}  dmg ×${g.state.dmgMult.toFixed(2)}  rate ×${g.state.rateMult.toFixed(2)}\n` +
      `${g.state.kills} kill  ${g.state.coins} coin  ${g.phase.state}`;
    this.frames = 0;
    this.elapsed = 0;
  }
}
