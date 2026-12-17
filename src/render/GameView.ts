import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Tuning } from '../data';
import { GameEvent } from '../core/EventQueue';
import { computeCameraPose, createCameraPose, fitVerticalFov } from '../logic/camera';
import { addTrauma, createShake, shakeOffset, stepShake } from '../logic/feel';
import { visibleSoldierCount } from '../logic/formation';
import { BossBar } from '../ui/BossBar';
import { BossIntro } from '../ui/BossIntro';
import { SquadLabel } from '../ui/SquadLabel';
import { BarrelView } from './BarrelView';
import { BossView } from './BossView';
import { createQualityGovernor, updateQualityGovernor, type QualityGovernor } from '../logic/quality';
import { ENEMY_KINDS } from '../entities/Zombies';
import { BulletView } from './BulletView';
import { ChargeWarning } from './ChargeWarning';
import { Effects } from './Effects';
import { Environment } from './environment';
import { GateView } from './GateView';
import { Highway } from './highway';
import { Weather } from './Weather';
import { PALETTE } from './palette';
import { skipMatricesWhileHidden } from './sceneGraph';
import { SquadView } from './SquadView';
import { setOutlineQuality } from './toon';
import { ZombieView } from './ZombieView';

/** Height above the road where the N label is anchored (over the front row), meters. */
const LABEL_HEIGHT = 2.2;
/** Largest camera offset at full trauma, meters. */
const SHAKE_METERS = 0.55;
/** Screen shake per event (PRD 6: gates, barrels, boss blows). */
const TRAUMA: Partial<Record<number, number>> = {
  [GameEvent.GatePassed]: 0.28,
  [GameEvent.BarrelDestroyed]: 0.32,
  [GameEvent.BarrelCrashed]: 0.4,
  [GameEvent.BossAttack]: 0.65,
  [GameEvent.BossKilled]: 0.9,
};
/** PRD 6: 0.3 s of slow motion when the boss dies. */
/** Camera "punch": a quick zoom-in (FOV degrees per unit) that springs back, on big moments. */
const PUNCH_DEGREES = 3.2;
const PUNCH: Partial<Record<number, number>> = {
  [GameEvent.GatePassed]: 0.3,
  [GameEvent.BarrelDestroyed]: 0.55,
  [GameEvent.BossAttack]: 0.8,
  [GameEvent.BossKilled]: 1.3,
};
const SLOWMO_TIME = 0.3;
const SLOWMO_SCALE = 0.25;

/** Draws the world state with three.js. Never mutates game state. */
export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly squad: SquadView;
  readonly zombies: ZombieView;
  private readonly chargeWarning = new ChargeWarning();
  readonly bullets: BulletView;
  readonly gates: GateView;
  readonly barrels: BarrelView;

  readonly effects = new Effects();
  readonly weather: Weather;
  private readonly boss = new BossView(ENEMY_KINDS);
  private readonly shake = createShake();
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private slowmo = 0;
  private punch = 0;
  /** Last frame's squad size and gun, to spot recruits and upgrades (cosmetic only). */
  private lastCount = 0;
  private lastWeapon = '';
  private readonly bossBar: BossBar;
  private readonly bossIntro: BossIntro;
  private readonly highway: Highway;
  private readonly environment: Environment;
  private readonly label: SquadLabel;
  private readonly pose = createCameraPose();
  private readonly labelPoint = new THREE.Vector3();
  /** Automatic graphics quality (M8). */
  readonly quality: QualityGovernor;
  private readonly phone: boolean;
  private readonly baseShadowMap: number;
  private aspect = 9 / 16;
  private width = 1;
  private height = 1;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly container: HTMLElement,
    uiRoot: HTMLElement,
    private readonly tuning: Tuning,
    barrelCapacity: number,
    /** `?quality=0..3` pins the level (testing); otherwise it adapts to the frame rate. */
    forcedQuality: number | null = null,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = true;
    // Neutral keeps the cartoon colors saturated (ACES washed them toward orange-grey).
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    // Real shadows give the low-poly shapes their depth. Smaller map on phones.
    const phone = Math.min(window.screen.width, window.screen.height) < 600;
    const shadowMapSize = phone ? 1024 : 2048;
    this.phone = phone;
    this.baseShadowMap = shadowMapSize;
    this.quality = createQualityGovernor(forcedQuality ?? 0, forcedQuality !== null);
    this.renderer.shadowMap.enabled = true;
    // PCF (three.js removed PCFSoftShadowMap and fell back to this with a warning).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(tuning.camera.fov, this.aspect, 0.5, 400);

    this.environment = new Environment(this.scene, shadowMapSize);

    this.highway = new Highway(tuning.world.roadWidth);
    this.scene.add(this.highway.root);
    this.weather = new Weather(this.environment, this.highway);
    this.scene.add(this.weather.root);

    this.squad = new SquadView(tuning.squad.maxVisibleSoldiers);
    this.scene.add(this.squad.root);
    this.zombies = new ZombieView(tuning.combat.maxZombies);
    this.scene.add(this.zombies.root);
    this.scene.add(this.chargeWarning.root);
    this.bullets = new BulletView(tuning.combat.maxBullets);
    this.scene.add(this.bullets.mesh);
    this.gates = new GateView(tuning.gates.capacity);
    this.scene.add(this.gates.root);
    this.barrels = new BarrelView(barrelCapacity);
    this.scene.add(this.barrels.root);
    this.scene.add(this.boss.root);
    this.scene.add(this.effects.root);
    this.label = new SquadLabel(uiRoot);
    this.bossBar = new BossBar(uiRoot);
    this.bossIntro = new BossIntro(uiRoot);

    this.applyQuality(this.quality.level);
    new ResizeObserver(() => this.resize()).observe(container);
    this.precompileShaders();
    this.scene.traverse(skipMatricesWhileHidden);
  }

  /**
   * Compiles every material up front, hidden ones included (ghost kinds, bosses,
   * rain), so the first ghost or boss on screen does not stall a phone (M8).
   */
  private precompileShaders(): void {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    this.renderer.compile(this.scene, this.camera);
    for (const o of hidden) o.visible = false;
  }

  /**
   * Quality level (logic/quality.ts): 0 full; 1 resolution ≤ 1.5× and no enemy
   * shadows; 2 resolution ≤ 1.25× and a 1024 shadow map; 3 resolution 1× and no shadows.
   */
  private applyQuality(level: number): void {
    const maxRatio = [2, 1.5, 1.25, 1][level] ?? 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxRatio));
    this.resize();
    this.zombies.setShadows(!this.phone && level === 0);
    setOutlineQuality(level);
    const sun = this.environment.sun;
    const map = level >= 2 ? Math.min(1024, this.baseShadowMap) : this.baseShadowMap;
    if (sun.shadow.mapSize.x !== map) {
      sun.shadow.mapSize.set(map, map);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sun.castShadow = level < 3;
  }

  /**
   * Renders the state interpolated `alpha` of the way from the previous tick to
   * the current one. `realDt` drives purely cosmetic animations.
   */
  render(game: Game, alpha: number, frameDt: number): void {
    const state = game.state;
    this.readFeelEvents(game);
    // Slow motion only stretches cosmetic time; the simulation has already stopped (Win).
    const realDt = this.slowmo > 0 ? frameDt * SLOWMO_SCALE : frameDt;
    this.slowmo = Math.max(0, this.slowmo - frameDt);
    if (updateQualityGovernor(this.quality, frameDt)) this.applyQuality(this.quality.level);
    stepShake(this.shake, frameDt);
    this.punch *= Math.exp(-frameDt * 8);
    if (this.punch < 0.002) this.punch = 0;
    const distance = state.prevDistance + (state.distance - state.prevDistance) * alpha;
    const squadX = state.prevSquadX + (state.squadX - state.prevSquadX) * alpha;

    this.highway.update(distance);
    this.environment.update(distance, performance.now() / 1000);
    const live = game.phase.state === 'Playing' || game.phase.state === 'BossFight';
    const weapon = game.data.weapons[state.weaponId];
    const interval = 1 / (weapon.fireRate * state.rateMult);
    this.celebrate(game, squadX);
    this.squad.update(state, game.formation, squadX, game.scrollSpeed, realDt, game.cooldowns, interval, live && !state.paused);
    this.zombies.update(game, alpha, realDt);
    this.chargeWarning.update(game, alpha, state.time);
    this.bullets.update(game, alpha);
    this.boss.update(game, alpha, realDt);
    this.squad.updateFlashes(state, game.formation, game.cooldowns, interval, squadX, live && !state.paused, this.effects);
    this.gates.update(game, alpha, realDt);
    this.barrels.update(game, alpha, squadX, realDt);
    this.applySkin(game);

    this.updateCamera(squadX);
    this.effects.update(game, this.camera, state.paused ? 0 : realDt);
    this.weather.update(game, realDt);
    // Every view has read this frame's simulation events.
    game.events.clear();
    this.renderer.render(this.scene, this.camera);

    // Project the label anchor after the camera moved this frame.
    // Anchor above the front row so the label never hides the squad.
    const visible = visibleSoldierCount(state.squadCount, this.tuning.squad.maxVisibleSoldiers);
    let frontZ = 0;
    for (let i = 0; i < visible; i++) frontZ = Math.min(frontZ, game.formation[i]?.z ?? 0);
    this.project(squadX, LABEL_HEIGHT, frontZ);
    this.label.update(this.labelPoint.x, this.labelPoint.y, state.squadCount, realDt);
    const boss = game.boss;
    this.project(boss.x, this.boss.height + 0.6, boss.z);
    this.bossBar.update(boss, game.data.enemies.bosses[boss.kind]?.name ?? '', this.labelPoint.x, this.labelPoint.y);
    this.bossIntro.update(boss, game.data.enemies.bosses[boss.kind], state.level, realDt);
  }

  /** World point → CSS pixels, left in `labelPoint`. */
  private project(x: number, y: number, z: number): void {
    const p = this.labelPoint.set(x, y, z).project(this.camera);
    p.x = ((p.x + 1) / 2) * this.width;
    p.y = ((1 - p.y) / 2) * this.height;
  }

  private readFeelEvents(game: Game): void {
    const e = game.events;
    const calm = this.reducedMotion.matches ? 0.3 : 1;
    for (let k = 0; k < e.length; k++) {
      const type = e.type[k] ?? 0;
      const trauma = TRAUMA[type];
      if (trauma) addTrauma(this.shake, trauma * calm);
      if (type === GameEvent.BossKilled) this.slowmo = SLOWMO_TIME;
      const punch = PUNCH[type];
      if (punch) this.punch = Math.min(1.5, this.punch + punch * calm);
    }
  }

  /**
   * New guards and a stronger gun are the big rewards of a run: they get a gold
   * burst, a glow on the guards and a camera punch. Read from the state, so it
   * covers gates, barrels and reward stacks alike.
   */
  private celebrate(game: Game, squadX: number): void {
    const s = game.state;
    const playing = game.phase.state === 'Playing' && s.distance > 1;
    const gained = s.squadCount - this.lastCount;
    const calm = this.reducedMotion.matches ? 0.3 : 1;
    if (playing && gained > 0) {
      this.effects.recruit(squadX, -0.6, gained);
      this.punch = Math.min(1.5, this.punch + 0.25 * calm);
    }
    if (playing && this.lastWeapon !== '' && s.weaponId !== this.lastWeapon) {
      const skin = game.data.weapons[s.weaponId].skin;
      const tint = skin === 'violet' ? PALETTE.tierViolet : skin === 'amber' ? PALETTE.tierAmber : PALETTE.tierTeal;
      this.effects.upgrade(squadX, -0.6, tint);
      this.squad.celebrate();
      this.punch = Math.min(1.5, this.punch + 0.7 * calm);
      addTrauma(this.shake, 0.25 * calm);
    }
    this.lastCount = s.squadCount;
    this.lastWeapon = s.weaponId;
  }

  private skin = '';

  /** Squad uniform follows the weapon tier (teal → amber → violet). */
  private applySkin(game: Game): void {
    const skin = game.data.weapons[game.state.weaponId].skin;
    if (skin === this.skin) return;
    this.skin = skin;
    const hex = skin === 'violet' ? PALETTE.tierViolet : skin === 'amber' ? PALETTE.tierAmber : PALETTE.tierTeal;
    this.squad.uniformMaterial.color.setHex(hex);
  }

  private updateCamera(squadX: number): void {
    const cfg = this.tuning.camera;
    const p = computeCameraPose(this.pose, squadX, 0, cfg);
    const sx = shakeOffset(this.shake, SHAKE_METERS, 0);
    const sy = shakeOffset(this.shake, SHAKE_METERS * 0.6, 1);
    this.camera.position.set(p.px + sx, p.py + sy, p.pz);
    this.camera.lookAt(p.tx + sx, p.ty + sy, p.tz);

    // Re-fit every frame so debug-GUI FOV tweaks apply immediately (cheap; only
    // rebuilds the projection when the value actually changes).
    const fov = fitVerticalFov(cfg.fov, cfg.referenceAspect, this.aspect) - this.punch * PUNCH_DEGREES;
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
