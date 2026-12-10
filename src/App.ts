import { AudioManager } from './audio/AudioManager';
import { Feedback } from './audio/Feedback';
import type { Game } from './core/Game';
import type { LevelDef } from './level/schema';
import { runBonus, type UpgradeId } from './logic/upgrades';
import { applyRunResult, buyUpgrade, fitSaveToLevels } from './save/SaveData';
import type { SaveManager } from './save/SaveManager';
import { Hud } from './ui/Hud';
import { LevelSelect } from './ui/LevelSelect';
import { MainMenu } from './ui/MainMenu';
import { PauseScreen } from './ui/PauseScreen';
import { ResultScreen } from './ui/ResultScreen';
import { SettingsScreen } from './ui/SettingsScreen';
import { UpgradeScreen } from './ui/UpgradeScreen';

type MenuPage = 'menu' | 'levels' | 'upgrades' | 'settings';

/**
 * The outer loop (PRD 2): menu → level → result → menu, plus the save.
 * Owns the HTML screens; the simulation never knows about any of this.
 */
export class App {
  private page: MenuPage = 'menu';
  private readonly hud: Hud;
  private readonly menu: MainMenu;
  private readonly levelSelect: LevelSelect;
  private readonly upgrades: UpgradeScreen;
  private readonly settings: SettingsScreen;
  private readonly pause: PauseScreen;
  private readonly result: ResultScreen;
  private readonly feedback: Feedback;

  constructor(
    private readonly game: Game,
    uiRoot: HTMLElement,
    private readonly levels: readonly LevelDef[],
    private readonly save: SaveManager,
  ) {
    const data = save.data;
    if (fitSaveToLevels(data, levels.length)) save.save();
    this.feedback = new Feedback(new AudioManager(), data.settings);
    this.applyUpgrades();
    // Dragging on a button or panel must not steer the squad underneath.
    uiRoot.addEventListener('pointerdown', (e) => e.stopPropagation());

    this.hud = new Hud(uiRoot, game, () => this.setPaused(true));
    this.menu = new MainMenu(uiRoot, data, levels.length, game.data.enemies.bosses, game.data.meta, {
      play: (id) => this.play(id),
      openLevels: () => {
        this.page = 'levels';
        this.levelSelect.open();
      },
      openUpgrades: () => (this.page = 'upgrades'),
      openSettings: () => (this.page = 'settings'),
    });
    this.levelSelect = new LevelSelect(uiRoot, data, levels, game.data.enemies.bosses, {
      play: (id) => this.play(id),
      back: () => (this.page = 'menu'),
    });
    this.upgrades = new UpgradeScreen(uiRoot, data, game.data.meta, (id) => this.buy(id), () => (this.page = 'menu'));
    this.settings = new SettingsScreen(uiRoot, data, () => save.save(), () => (this.page = 'menu'));
    this.pause = new PauseScreen(uiRoot, {
      resume: () => this.setPaused(false),
      restart: () => game.restart(),
      quit: () => this.toMenu(),
    });
    this.result = new ResultScreen(uiRoot, game, levels.length, {
      next: () => this.play(game.state.level + 1),
      retry: () => game.restart(),
      menu: () => this.toMenu(),
      totalCoins: () => data.coins,
    });

    game.phase.onChange((to) => {
      if (to !== 'Win' && to !== 'Lose') return;
      this.bankRun(to === 'Win');
      this.feedback.runEnded(to === 'Win');
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') this.setPaused(!game.state.paused);
    });
    // Phones: switching apps or locking the screen pauses the run.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.setPaused(true);
    });
  }

  play(id: number): void {
    const level = this.levels.find((l) => l.id === id) ?? this.levels[0];
    if (!level) return;
    this.applyUpgrades();
    this.game.startLevel(level);
  }

  toMenu(): void {
    this.page = 'menu';
    this.menu.reset();
    this.game.toMenu();
    this.update(0); // fill the menu now, not on the next frame
  }

  /** Reads this frame's simulation events: call after the ticks, before rendering. */
  feel(): void {
    this.feedback.update(this.game);
  }

  weather(thunder: boolean): void {
    this.feedback.weather(thunder);
  }

  update(dt: number): void {
    const phase = this.game.phase.state;
    const inMenu = phase === 'Menu';
    this.menu.root.hidden = !inMenu || this.page !== 'menu';
    this.levelSelect.root.hidden = !inMenu || this.page !== 'levels';
    this.upgrades.root.hidden = !inMenu || this.page !== 'upgrades';
    this.settings.root.hidden = !inMenu || this.page !== 'settings';
    if (inMenu && this.page === 'menu') this.menu.update();
    if (inMenu && this.page === 'levels') this.levelSelect.update();
    if (inMenu && this.page === 'upgrades') this.upgrades.update();
    this.pause.show(this.running && this.game.state.paused);
    this.hud.update();
    this.result.update(dt);
  }

  private get running(): boolean {
    const phase = this.game.phase.state;
    return phase === 'Playing' || phase === 'BossFight';
  }

  private setPaused(paused: boolean): void {
    if (!this.running) return;
    this.game.state.paused = paused;
  }

  private buy(id: UpgradeId): void {
    if (!buyUpgrade(this.save.data, id, this.game.data.meta)) return;
    this.applyUpgrades();
    this.save.save();
  }

  private applyUpgrades(): void {
    this.game.bonus = runBonus(this.save.data.upgrades, this.game.data.meta);
  }

  /** Called once per finished run, the moment it ends. */
  private bankRun(won: boolean): void {
    const s = this.game.state;
    applyRunResult(this.save.data, { won, level: s.level, coins: s.coins, stars: s.stars }, this.levels.length);
    this.save.save();
  }
}
