import './ui/style.css';
import { FixedTimestep } from './core/FixedTimestep';
import { Game } from './core/Game';
import { loadGameData } from './data';
import { GameView } from './render/GameView';
import { InputSystem } from './systems/InputSystem';
import { RunBanner } from './ui/RunBanner';

const container = document.getElementById('game');
const canvas = document.getElementById('game-canvas');
const uiRoot = document.getElementById('ui-root');
if (!(container instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement) || !(uiRoot instanceof HTMLElement)) {
  throw new Error('index.html must contain #game, canvas#game-canvas and #ui-root');
}

const data = loadGameData();
const tuning = data.tuning;
const game = new Game(data, Date.now() & 0xffff);
const view = new GameView(canvas, container, uiRoot, tuning, data.barrels.capacity);
game.input = new InputSystem(container, () => ({
  roadWidth: tuning.world.roadWidth,
  dragSensitivity: tuning.input.dragSensitivity,
}));
const loop = new FixedTimestep(1 / tuning.simulation.tickRate, tuning.simulation.maxSubSteps);

// No menu yet (M6), so the run starts immediately.
game.phase.transition('Playing');
const banner = new RunBanner(uiRoot, game);

const params = new URLSearchParams(location.search);
const debugEnabled = params.has('debug') || (import.meta.env.DEV && !params.has('nodebug'));
let debug: { frame(realDt: number): void } | null = null;
if (debugEnabled) {
  void import('./ui/DebugOverlay').then(({ DebugOverlay }) => {
    debug = new DebugOverlay(container, game, view);
  });
}

let last = performance.now();
function frame(now: number): void {
  // Clamp long stalls (tab switch, breakpoint) so the sim never jumps far ahead.
  const realDt = Math.min((now - last) / 1000, 0.25);
  last = now;

  const ticks = loop.advance(realDt);
  for (let i = 0; i < ticks; i++) game.tick(loop.step);
  view.render(game, loop.alpha, realDt);
  banner.update();
  debug?.frame(realDt);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
