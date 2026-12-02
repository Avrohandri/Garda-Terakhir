import './ui/style.css';
import { FixedTimestep } from './core/FixedTimestep';
import { Game } from './core/Game';
import { loadTuning } from './data';
import { GameView } from './render/GameView';

const container = document.getElementById('game');
const canvas = document.getElementById('game-canvas');
if (!(container instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement)) {
  throw new Error('index.html must contain #game and canvas#game-canvas');
}

const tuning = loadTuning();
const game = new Game(tuning);
const view = new GameView(canvas, container, tuning);
const loop = new FixedTimestep(1 / tuning.simulation.tickRate, tuning.simulation.maxSubSteps);

// M0: no menu yet, so the world starts scrolling immediately.
game.phase.transition('Playing');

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
  view.render(game.state, loop.alpha);
  debug?.frame(realDt);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
