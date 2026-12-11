import minigunUrl from '../assets/sfx/minigun.mp3?url';
import pistolUrl from '../assets/sfx/pistol.mp3?url';
import rifleUrl from '../assets/sfx/rifle.mp3?url';
import shotgunUrl from '../assets/sfx/shotgun.mp3?url';
import smgUrl from '../assets/sfx/smg.mp3?url';
import type { WeaponId } from '../data';
import { RateLimiter, VoiceLimiter } from '../logic/feel';
import { LEVEL_TRACK, MENU_TRACK, degreeFrequency, type Track } from './music';

/** PRD 6: at most 8 gunshots at once. */
export const MAX_SHOT_VOICES = 8;

interface ShotSound {
  /** Noise band center (Hz), length (s), loudness, and an optional low "body" tone. */
  band: number;
  length: number;
  gain: number;
  body: number;
}

/**
 * Recorded gunshots supplied by the project owner (src/assets/sfx). Each file is
 * cut to its blast: `offset` skips leading silence, `length` drops the long
 * tail (with a short fade), so rapid fire stays punchy.
 */
interface ShotSample {
  url: string;
  offset: number;
  length: number;
  gain: number;
}

const SAMPLES: Record<WeaponId, ShotSample> = {
  pistol: { url: pistolUrl, offset: 0.15, length: 0.42, gain: 0.55 },
  smg: { url: smgUrl, offset: 0, length: 0.2, gain: 0.45 },
  rifle: { url: rifleUrl, offset: 0.02, length: 0.38, gain: 0.5 },
  shotgun: { url: shotgunUrl, offset: 0.02, length: 0.6, gain: 0.6 },
  minigun: { url: minigunUrl, offset: 0, length: 0.2, gain: 0.4 },
};

/** Synth fallback while the samples load (or if they fail to decode). */
const SHOTS: Record<WeaponId, ShotSound> = {
  pistol: { band: 1800, length: 0.08, gain: 0.35, body: 220 },
  smg: { band: 2600, length: 0.05, gain: 0.25, body: 300 },
  rifle: { band: 1400, length: 0.1, gain: 0.35, body: 150 },
  shotgun: { band: 700, length: 0.2, gain: 0.55, body: 90 },
  minigun: { band: 3200, length: 0.04, gain: 0.2, body: 0 },
};

export type Sfx =
  | 'hit'
  | 'zombieDie'
  | 'gateGood'
  | 'gateBad'
  | 'barrelBreak'
  | 'reward'
  | 'hurt'
  | 'bossRoar'
  | 'bossHit'
  | 'win'
  | 'lose'
  | 'click'
  | 'boarSnort'
  | 'boarSqueal'
  | 'recruit'
  | 'upgrade'
  | 'coin'
  | 'whoosh'
  | 'bossDie';

export type MusicTrack = 'menu' | 'level' | null;

/**
 * All sound is synthesized with Web Audio (no audio files, so nothing to
 * license). The context starts on the first tap/key press, as browsers require.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly shotVoices = new VoiceLimiter(MAX_SHOT_VOICES);
  private readonly limits: Partial<Record<Sfx, RateLimiter>> = {
    hit: new RateLimiter(18, 4),
    zombieDie: new RateLimiter(12, 4),
    boarSnort: new RateLimiter(1, 1),
    boarSqueal: new RateLimiter(4, 2),
    hurt: new RateLimiter(6, 2),
    reward: new RateLimiter(6, 3),
    coin: new RateLimiter(10, 3),
    recruit: new RateLimiter(4, 2),
    whoosh: new RateLimiter(4, 2),
  };
  private sound = true;
  private music = true;
  private track: MusicTrack = null;
  private trackStart = 0;
  private nextStep = 0;
  private readonly samples: Partial<Record<WeaponId, { buffer: AudioBuffer; norm: number }>> = {};

  constructor() {
    const unlock = (): void => this.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  get started(): boolean {
    return this.ctx !== null;
  }

  setEnabled(sound: boolean, music: boolean): void {
    if (sound === this.sound && music === this.music) return;
    this.sound = sound;
    this.music = music;
    this.applyVolumes();
  }

  setTrack(track: MusicTrack): void {
    if (track === this.track) return;
    this.track = track;
    if (!this.ctx) return;
    this.trackStart = this.ctx.currentTime + 0.1;
    this.nextStep = 0;
  }

  /** Schedules the music a little ahead; call every frame. */
  update(): void {
    const ctx = this.ctx;
    if (!ctx || !this.track || !this.music) return;
    const t = this.track === 'menu' ? MENU_TRACK : LEVEL_TRACK;
    const step = 60 / t.bpm / 4;
    // After a stall (tab hidden), skip ahead instead of playing a pile of notes.
    if (this.trackStart + this.nextStep * step < ctx.currentTime - 0.2) {
      this.nextStep = Math.ceil((ctx.currentTime - this.trackStart) / step);
    }
    while (this.trackStart + this.nextStep * step < ctx.currentTime + 0.25) {
      this.playStep(t, this.nextStep % t.steps, this.trackStart + this.nextStep * step, step);
      this.nextStep++;
    }
  }

  /** Rolling thunder: low filtered noise with a slow swell. */
  thunder(): void {
    const ctx = this.ready();
    if (!ctx || !this.sfxBus || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, t);
    lp.frequency.exponentialRampToValueAtTime(70, t + 2.5);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.9, t + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.8);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    src.connect(lp).connect(gain).connect(this.sfxBus);
    src.start(t);
    src.stop(t + 2.9);
  }

  /** One gunshot, unless 8 are already sounding. */
  shot(weapon: WeaponId): void {
    const ctx = this.ready();
    if (!ctx) return;
    const sample = this.samples[weapon];
    if (sample) {
      this.playSample(ctx, weapon, sample.buffer, sample.norm);
      return;
    }
    const s = SHOTS[weapon];
    if (!this.shotVoices.tryStart(ctx.currentTime, s.length)) return;
    const t = ctx.currentTime;
    const detune = 0.9 + Math.random() * 0.2;
    this.noiseBurst(t, s.length, s.band * detune, 1.2, s.gain);
    if (s.body) this.tone('square', s.body * detune, s.body * 0.5, t, s.length, s.gain * 0.35);
  }

  play(name: Sfx): void {
    const ctx = this.ready();
    if (!ctx) return;
    const limit = this.limits[name];
    if (limit && !limit.take(ctx.currentTime)) return;
    const t = ctx.currentTime;
    switch (name) {
      case 'hit':
        // A soft thwack, a little different every time.
        this.noiseBurst(t, 0.035, 700 + Math.random() * 700, 2, 0.12);
        break;
      case 'zombieDie':
        this.tone('sine', 180, 55, t, 0.16, 0.35);
        this.noiseBurst(t, 0.08, 400, 1, 0.15);
        break;
      case 'gateGood':
        [0, 2, 4, 5].forEach((d, i) => this.tone('triangle', degreeFrequency(392, d), 0, t + i * 0.06, 0.18, 0.3));
        break;
      case 'gateBad':
        [3, 1, -1].forEach((d, i) => this.tone('sawtooth', degreeFrequency(220, d), 0, t + i * 0.08, 0.2, 0.18));
        break;
      case 'barrelBreak':
        // Crack, boom, then the loot jingles out.
        this.noiseBurst(t, 0.05, 2600, 1.5, 0.35);
        this.noiseBurst(t, 0.35, 500, 0.7, 0.5);
        this.tone('sine', 120, 40, t, 0.25, 0.55);
        [0, 2, 4].forEach((d, i) => this.bell(degreeFrequency(1046, d), t + 0.1 + i * 0.045, 0.25, 0.12));
        break;
      case 'reward':
        this.bell(degreeFrequency(784, 0), t, 0.5, 0.25);
        this.bell(degreeFrequency(784, 2), t + 0.07, 0.5, 0.2);
        break;
      case 'hurt':
        this.tone('square', 140, 90, t, 0.12, 0.2);
        break;
      case 'bossRoar':
        this.roar(t);
        break;
      case 'bossHit':
        this.tone('sine', 90, 30, t, 0.4, 0.8);
        this.noiseBurst(t, 0.3, 250, 0.8, 0.5);
        break;
      case 'win':
        [0, 2, 4, 5, 7].forEach((d, i) => this.bell(degreeFrequency(523, d), t + i * 0.12, 0.7, 0.3));
        break;
      case 'lose':
        [4, 3, 1, 0].forEach((d, i) => this.tone('triangle', degreeFrequency(262, d), 0, t + i * 0.18, 0.35, 0.3));
        break;
      case 'click':
        this.tone('triangle', 880, 0, t, 0.05, 0.15);
        break;
      case 'boarSnort':
        // Two rough grunts as a babi ngepet column starts its charge.
        this.grunt(t, 95, 0.22, 0.45);
        this.grunt(t + 0.26, 80, 0.3, 0.5);
        this.noiseBurst(t + 0.02, 0.18, 700, 1.4, 0.25);
        break;
      case 'recruit':
        // Bright rising chime + shimmer: more guards!
        [0, 2, 4].forEach((d, i) => this.bell(degreeFrequency(659, d + i), t + i * 0.05, 0.35, 0.22));
        this.sweep(t, 900, 4200, 0.3, 0.1);
        break;
      case 'upgrade':
        // Power-up: a filtered saw winds up, then a bell chord lands with a shimmer.
        this.riser(t, 180, 900, 0.42, 0.22);
        [0, 2, 4, 7].forEach((d) => this.bell(degreeFrequency(523, d), t + 0.4, 0.8, 0.16));
        this.sweep(t + 0.38, 1500, 6000, 0.45, 0.12);
        break;
      case 'coin':
        this.tone('sine', 1568, 0, t, 0.1, 0.1);
        this.tone('sine', 2093, 0, t + 0.045, 0.16, 0.09);
        break;
      case 'whoosh':
        this.sweep(t, 300, 2400, 0.28, 0.28);
        break;
      case 'bossDie':
        this.tone('sine', 95, 26, t, 1.1, 0.9);
        this.noiseBurst(t, 0.9, 320, 0.6, 0.6);
        this.noiseBurst(t, 0.08, 2400, 1.2, 0.35);
        break;
      case 'boarSqueal':
        this.tone('sawtooth', 620, 1150, t, 0.09, 0.12);
        this.tone('sawtooth', 1150, 420, t + 0.09, 0.2, 0.12);
        this.noiseBurst(t, 0.12, 1500, 2, 0.12);
        break;
    }
  }

  /**
   * A ghost pops. `step` climbs the scale while kills keep coming (a combo), so a
   * wave mowed down plays as a rising run of notes.
   */
  kill(step: number): void {
    const ctx = this.ready();
    if (!ctx || !this.limits.zombieDie?.take(ctx.currentTime)) return;
    const t = ctx.currentTime;
    const f = degreeFrequency(392, step);
    this.tone('sine', f * 1.6, f * 0.75, t, 0.09, 0.3);
    this.tone('triangle', f * 2, 0, t + 0.012, 0.06, 0.08);
    this.noiseBurst(t, 0.06, 1300 + step * 140, 1.2, 0.13);
  }

  // --- internals -----------------------------------------------------------

  /** Band-passed noise whose band slides from `from` to `to` Hz (whoosh / shimmer). */
  private sweep(t: number, from: number, to: number, length: number, peak: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + length * 0.6);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(gain).connect(this.sfxBus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + length + 0.02);
  }

  /** Sawtooth gliding up through an opening lowpass (power-up wind-up). */
  private riser(t: number, from: number, to: number, length: number, peak: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(400, t);
    filter.frequency.exponentialRampToValueAtTime(4000, t + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + length * 0.8);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length + 0.05);
    osc.connect(filter).connect(gain).connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + length + 0.08);
  }

  private playSample(ctx: AudioContext, weapon: WeaponId, buffer: AudioBuffer, norm: number): void {
    const cfg = SAMPLES[weapon];
    const rate = 0.94 + Math.random() * 0.12; // a little variety between shots
    const length = Math.min(cfg.length, buffer.duration - cfg.offset) / rate;
    if (length <= 0 || !this.shotVoices.tryStart(ctx.currentTime, length) || !this.sfxBus) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    const peak = cfg.gain * norm;
    gain.gain.setValueAtTime(peak, t);
    gain.gain.setValueAtTime(peak, t + Math.max(0, length - 0.05));
    gain.gain.linearRampToValueAtTime(0.0001, t + length);
    src.connect(gain).connect(this.sfxBus);
    src.start(t, cfg.offset);
    src.stop(t + length + 0.01);
  }

  /** Fetches and decodes the gunshot files; until then the synth shots play. */
  private loadSamples(ctx: AudioContext): void {
    for (const weapon of Object.keys(SAMPLES) as WeaponId[]) {
      fetch(SAMPLES[weapon].url)
        .then((r) => r.arrayBuffer())
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => {
          // Normalize: the files were recorded at very different levels.
          let max = 0;
          for (let c = 0; c < buffer.numberOfChannels; c++) {
            const d = buffer.getChannelData(c);
            for (let i = 0; i < d.length; i++) max = Math.max(max, Math.abs(d[i] ?? 0));
          }
          this.samples[weapon] = { buffer, norm: max > 0 ? 1 / max : 1 };
        })
        .catch(() => {
          /* keep the synth fallback */
        });
    }
  }

  private unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.sfxBus.connect(comp);
    this.musicBus.connect(comp);
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = noise;
    this.ctx = ctx;
    this.loadSamples(ctx);
    this.applyVolumes();
    const track = this.track;
    this.track = null;
    this.setTrack(track);
  }

  private ready(): AudioContext | null {
    return this.sound && this.ctx?.state === 'running' ? this.ctx : null;
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.sfxBus || !this.musicBus) return;
    const t = this.ctx.currentTime;
    this.sfxBus.gain.setTargetAtTime(this.sound ? 0.7 : 0, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.music ? 0.32 : 0, t, 0.2);
  }

  private envelope(gain: GainNode, t: number, length: number, peak: number): void {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  }

  private tone(type: OscillatorType, from: number, to: number, t: number, length: number, peak: number, bus = this.sfxBus): void {
    const ctx = this.ctx;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to > 0) osc.frequency.exponentialRampToValueAtTime(to, t + length);
    this.envelope(gain, t, length, peak);
    osc.connect(gain).connect(bus);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  private noiseBurst(t: number, length: number, band: number, q: number, peak: number, bus = this.sfxBus): void {
    const ctx = this.ctx;
    if (!ctx || !bus || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = band;
    filter.Q.value = q;
    const gain = ctx.createGain();
    this.envelope(gain, t, length, peak);
    src.connect(filter).connect(gain).connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + length + 0.02);
  }

  /** Metallic two-partial strike (saron/bonang-like). */
  private bell(freq: number, t: number, length: number, peak: number, bus = this.sfxBus): void {
    this.tone('sine', freq, 0, t, length, peak, bus);
    this.tone('sine', freq * 2.76, 0, t, length * 0.4, peak * 0.3, bus);
  }

  private roar(t: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(70, t);
    osc.frequency.linearRampToValueAtTime(110, t + 0.4);
    osc.frequency.linearRampToValueAtTime(55, t + 1.3);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 18;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 12;
    lfo.connect(lfoGain).connect(osc.frequency);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.6, t + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    osc.connect(filter).connect(gain).connect(this.sfxBus);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 1.45);
    lfo.stop(t + 1.45);
    this.noiseBurst(t, 1.2, 300, 0.6, 0.3);
  }

  /** Low, rough pig grunt: a sawtooth buzzed by a fast LFO through a lowpass. */
  private grunt(t: number, pitch: number, length: number, peak: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(pitch * 1.3, t);
    osc.frequency.exponentialRampToValueAtTime(pitch, t + length);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 32;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = pitch * 0.35;
    lfo.connect(lfoGain).connect(osc.frequency);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(filter).connect(gain).connect(this.sfxBus);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + length + 0.02);
    lfo.stop(t + length + 0.02);
  }

  private playStep(track: Track, i: number, t: number, step: number): void {
    const bus = this.musicBus;
    const m = track.melody[i] ?? -1;
    if (m >= 0) this.bell(degreeFrequency(track.root * 2, m), t, step * 3, 0.16, bus);
    const b = track.bass[i] ?? -1;
    if (b >= 0) this.tone('triangle', degreeFrequency(track.root / 2, b), 0, t, step * 6, 0.3, bus);
    const d = track.drum[i] ?? 0;
    if (d === 1) this.tone('sine', 110, 50, t, 0.18, 0.5, bus);
    else if (d === 2) this.noiseBurst(t, 0.06, 2400, 1.5, 0.12, bus);
    if (track.gong.includes(i)) {
      this.tone('sine', track.root / 4, 0, t, step * 14, 0.4, bus);
      this.tone('sine', (track.root / 4) * 1.5, 0, t, step * 8, 0.12, bus);
    }
  }
}
