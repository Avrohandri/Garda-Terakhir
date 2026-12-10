import '@fontsource/lilita-one';
import './ui/style.css';
import { App } from './App';
import { FixedTimestep } from './core/FixedTimestep';
import { Game } from './core/Game';
import { loadGameData } from './data';
import { loadLevels } from './level';
import { SaveManager } from './save/SaveManager';
import { GameView } from './render/GameView';
import { InputSystem } from './systems/InputSystem';

const container = document.getElementById('game');
const canvas = document.getElementById('game-canvas');
const uiRoot = document.getElementById('ui-root');
if (!(container instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement) || !(uiRoot instanceof HTMLElement)) {
  throw new Error('index.html must contain #game, canvas#game-canvas and #ui-root');
}

const data = loadGameData();
const tuning = data.tuning;
const game = new Game(data, Date.now() & 0xffff);
const params = new URLSearchParams(location.search);
const forcedQuality = params.has('quality') ? Number(params.get('quality')) : null;
const view = new GameView(canvas, container, uiRoot, tuning, data.barrels.capacity, forcedQuality);
game.input = new InputSystem(container, () => ({
  roadWidth: tuning.world.roadWidth,
  dragSensitivity: tuning.input.dragSensitivity,
}));
const loop = new FixedTimestep(1 / tuning.simulation.tickRate, tuning.simulation.maxSubSteps);

const levels = loadLevels();
const app = new App(game, uiRoot, levels, new SaveManager());
const playLevel = (id: number): void => app.play(id);
// `?level=N` skips the menu (testing), `?sandbox` plays endless random spawns.
if (params.has('sandbox')) {
  tuning.sandbox.enabled = true;
  game.restart();
} else if (params.has('level')) {
  playLevel(Number(params.get('level')));
} else {
  app.toMenu();
}

const debugEnabled = params.has('debug') || (import.meta.env.DEV && !params.has('nodebug'));
let debug: { frame(realDt: number): void } | null = null;
if (debugEnabled) {
  void import('./ui/DebugOverlay').then(({ DebugOverlay }) => {
    debug = new DebugOverlay(container, game, view, levels.length, playLevel);
  });
}

let last = performance.now();
function frame(now: number): void {
  // Clamp long stalls (tab switch, breakpoint) so the sim never jumps far ahead.
  const realDt = Math.min((now - last) / 1000, 0.25);
  last = now;

  const ticks = loop.advance(realDt);
  for (let i = 0; i < ticks; i++) game.tick(loop.step);
  app.feel();
  view.render(game, loop.alpha, realDt);
  app.weather(view.weather.consumeThunder());
  app.update(realDt);
  debug?.frame(realDt);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
