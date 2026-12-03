import './ui/style.css';
import { FixedTimestep } from './core/FixedTimestep';
import { Game } from './core/Game';
import { loadGameData } from './data';
import { loadLevels } from './level';
import { GameView } from './render/GameView';
import { InputSystem } from './systems/InputSystem';
import { Hud } from './ui/Hud';
import { ResultScreen } from './ui/ResultScreen';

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

const params = new URLSearchParams(location.search);
const levels = loadLevels();
const playLevel = (id: number): void => {
  const level = levels.find((l) => l.id === id) ?? levels[0];
  if (level) game.startLevel(level);
};
// No menu yet (M6), so a run starts immediately. `?level=N` jumps to a level,
// `?sandbox` plays endless random spawns instead.
if (params.has('sandbox')) {
  tuning.sandbox.enabled = true;
  game.restart();
} else {
  playLevel(Number(params.get('level') ?? 1));
}
const hud = new Hud(uiRoot, game);
const result = new ResultScreen(uiRoot, game, levels.length, () => playLevel(game.state.level + 1));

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
  view.render(game, loop.alpha, realDt);
  hud.update();
  result.update(realDt);
  debug?.frame(realDt);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
