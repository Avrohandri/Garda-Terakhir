import { GameEvent } from '../core/EventQueue';
import type { Game } from '../core/Game';
import { ENEMY_KINDS } from '../entities/Zombies';
import type { SaveData } from '../save/SaveData';
import type { AudioManager } from './AudioManager';

/** At most this many gunshot attempts per frame (the voice limiter caps what is heard). */
const SHOTS_PER_FRAME = 3;
const BABI = ENEMY_KINDS.indexOf('babi');
/** A babi ngepet column snorts when its front comes this close (m), as its warning strip lights up. */
const SNORT_FROM = -46;
/** Kills closer together than this (s) keep a combo going: each pop sounds a step higher. */
const COMBO_GAP = 0.45;
const COMBO_TOP = 9;

/**
 * Turns simulation events into sound and device vibration (PRD 6). Must run
 * after the ticks and before `GameView.render`, which clears the events.
 */
export class Feedback {
  private lastShots = 0;
  private bossWasActive = false;
  private lastVibrate = 0;
  private chargeComing = false;
  private combo = 0;
  private lastKill = -1;
  private lastCoins = 0;
  private lastCount = 0;
  private lastWeapon = '';

  constructor(
    private readonly audio: AudioManager,
    private readonly settings: SaveData['settings'],
  ) {}

  update(game: Game): void {
    const s = game.state;
    const phase = game.phase.state;
    this.audio.setEnabled(this.settings.sound, this.settings.music);
    this.audio.setTrack(phase === 'Menu' ? 'menu' : phase === 'Playing' || phase === 'BossFight' ? 'level' : null);
    this.audio.update();

    // Gunshots come from the shot counter: there are far too many for the event queue.
    const fired = s.shots - this.lastShots;
    this.lastShots = s.shots;
    if (fired > 0 && !s.paused) for (let i = 0; i < Math.min(fired, SHOTS_PER_FRAME); i++) this.audio.shot(s.weaponId);

    if (game.boss.active && !this.bossWasActive) this.audio.play('bossRoar');
    this.bossWasActive = game.boss.active;

    // A babi ngepet charge starts: snort once when the first boar comes into warning range.
    let coming = false;
    const z = game.zombies;
    for (let i = 0; i < z.highWater && !coming; i++) {
      coming = z.alive[i] === 1 && z.kind[i] === BABI && (z.z[i] ?? -99) > SNORT_FROM && (z.z[i] ?? 0) < 0;
    }
    if (coming && !this.chargeComing && !s.paused) this.audio.play('boarSnort');
    this.chargeComing = coming;

    // Rewards read from the state (gates, barrels and stacks alike): more guards, a better gun, coins.
    const playing = phase === 'Playing' && s.distance > 1;
    if (playing && s.squadCount > this.lastCount) this.audio.play('recruit');
    if (playing && this.lastWeapon !== '' && s.weaponId !== this.lastWeapon) {
      this.audio.play('upgrade');
      this.vibrate([30, 40, 60]);
    }
    if (Math.floor(s.coins) > this.lastCoins && playing) this.audio.play('coin');
    this.lastCount = s.squadCount;
    this.lastWeapon = s.weaponId;
    this.lastCoins = Math.floor(s.coins);

    const now = performance.now() / 1000;
    const e = game.events;
    for (let k = 0; k < e.length; k++) {
      switch (e.type[k]) {
        case GameEvent.BulletHit:
          this.audio.play('hit');
          break;
        case GameEvent.ZombieKilled:
          this.combo = now - this.lastKill < COMBO_GAP ? Math.min(this.combo + 1, COMBO_TOP) : 0;
          this.lastKill = now;
          if (e.a[k] === BABI) this.audio.play('boarSqueal');
          else this.audio.kill(this.combo);
          break;
        case GameEvent.ZombieContact:
        case GameEvent.BarrelCrashed:
          this.audio.play('hurt');
          this.vibrate(30);
          break;
        case GameEvent.GatePassed:
          this.audio.play((e.a[k] ?? 0) < 0 ? 'gateBad' : 'gateGood');
          this.audio.play('whoosh');
          if ((e.a[k] ?? 0) < 0) this.vibrate(40);
          break;
        case GameEvent.BarrelDestroyed:
          this.audio.play('barrelBreak');
          break;
        case GameEvent.RewardGiven:
          this.audio.play('reward');
          break;
        case GameEvent.BossAttack:
          this.audio.play('bossHit');
          this.vibrate(70);
          break;
        case GameEvent.BossKilled:
          this.audio.play('bossDie');
          this.vibrate([60, 40, 120], true);
          break;
      }
    }
  }

  /** Thunder from the (cosmetic) weather layer. The rain itself is silent (the user's choice). */
  weather(thunder: boolean): void {
    if (thunder) this.audio.thunder();
  }

  /** Jingles and the win buzz, called once when a run ends. */
  runEnded(won: boolean): void {
    this.audio.play(won ? 'win' : 'lose');
    if (won) this.vibrate([80, 60, 160], true);
  }

  private vibrate(pattern: number | number[], force = false): void {
    if (!this.settings.vibration || typeof navigator.vibrate !== 'function') return;
    // Browsers refuse (and log an error) until the player has tapped the page.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    const now = performance.now();
    if (!force && now - this.lastVibrate < 150) return;
    this.lastVibrate = now;
    navigator.vibrate(pattern);
  }
}
