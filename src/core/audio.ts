import Phaser from 'phaser';
import { Ambience } from '@/core/ambience';

/**
 * Built-in synth background music. Off: instead of music each world plays
 * natural ambience (rain, wind, drips, thunder) from src/core/ambience.ts.
 */
const SYNTH_MUSIC = false;

/**
 * Recorded ambience files (src/assets/audio/music/) and which track reuses
 * which, so one recording can serve several worlds:
 *   title  = forest at night      world2 = rain in the forest
 *   world3 = thunderstorm in the forest
 */
const MUSIC_FALLBACK: Partial<Record<MusicKey, MusicKey>> = {
  world1: 'title',
  lab: 'title',
  boss: 'world3',
};

/**
 * Decodify sound: synthesised with WebAudio, so the game ships with zero
 * audio files and still sounds like a game.
 *
 * If an audio file with the same key was preloaded (see `src/core/assets.ts`),
 * that file is played instead of the synth. Missing files are never an error.
 *
 * Everything here is fail-safe: no AudioContext (tests, old browsers) means
 * silence, never a crash.
 */

export type SfxKey =
  | 'jump'
  | 'land'
  | 'coin'
  | 'stomp'
  | 'hurt'
  | 'die'
  | 'spring'
  | 'dash'
  | 'switch'
  | 'checkpoint'
  | 'fragment'
  | 'life'
  | 'win'
  | 'select'
  | 'confirm'
  | 'oracle'
  | 'boss-hit'
  | 'boss-shot'
  | 'boss-intro';

export type MusicKey = 'title' | 'world1' | 'world2' | 'world3' | 'boss' | 'lab';

const SETTINGS_KEY = 'decodify.audio.v1';

interface AudioSettings {
  muted: boolean;
  music: number;
  sfx: number;
}

type Wave = OscillatorType;

interface Note {
  f: number;
  t: number;
  d: number;
  wave?: Wave;
  vol?: number;
  slide?: number;
}

/** Song patterns: [bass notes per bar], [lead melody], tempo. Pure data. */
const SONGS: Record<MusicKey, { bpm: number; bass: number[]; lead: number[]; wave: Wave }> = {
  title: { bpm: 96, bass: [45, 45, 41, 43], lead: [69, 72, 76, 74, 72, 69, 67, 69], wave: 'triangle' },
  world1: {
    bpm: 128,
    bass: [45, 45, 48, 43],
    lead: [69, 0, 72, 69, 76, 0, 74, 72, 69, 0, 67, 69, 72, 0, 71, 0],
    wave: 'square',
  },
  world2: {
    bpm: 118,
    bass: [40, 40, 43, 38],
    lead: [64, 67, 0, 71, 69, 0, 67, 64, 62, 0, 64, 67, 0, 0, 64, 0],
    wave: 'square',
  },
  world3: {
    bpm: 140,
    bass: [38, 38, 41, 36],
    lead: [62, 65, 69, 65, 74, 0, 72, 69, 65, 0, 62, 65, 69, 0, 67, 0],
    wave: 'sawtooth',
  },
  boss: {
    bpm: 156,
    bass: [36, 36, 37, 36],
    lead: [60, 63, 0, 60, 66, 0, 63, 60, 67, 66, 63, 0, 60, 0, 59, 0],
    wave: 'sawtooth',
  },
  lab: {
    bpm: 110,
    bass: [43, 46, 41, 45],
    lead: [67, 0, 70, 0, 74, 72, 0, 70, 67, 0, 65, 0, 67, 0, 0, 0],
    wave: 'triangle',
  },
};

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class AudioSystem {
  private ctx?: AudioContext;
  private master?: GainNode;
  private musicBus?: GainNode;
  private sfxBus?: GainNode;
  private settings: AudioSettings = { muted: false, music: 0.5, sfx: 0.7 };
  private scene?: Phaser.Scene;
  private currentSong?: MusicKey;
  private songTimer?: number;
  private nextBeatTime = 0;
  private step = 0;
  private fileMusic?: Phaser.Sound.BaseSound;
  private ambience?: Ambience;

  constructor() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null;
      if (raw) this.settings = { ...this.settings, ...(JSON.parse(raw) as Partial<AudioSettings>) };
    } catch {
      // ignore corrupt settings
    }
  }

  /** Bind to a scene so file-based sounds (if any) can be played. */
  attach(scene: Phaser.Scene): void {
    this.scene = scene;
    scene.sound.mute = this.settings.muted;
  }

  /** Browsers only allow audio after a gesture: call on first key/click. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
        this.musicBus = this.ctx.createGain();
        this.musicBus.connect(this.master);
        this.sfxBus = this.ctx.createGain();
        this.sfxBus.connect(this.master);
        this.applyVolumes();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      // A track was requested before the first click/key: start it now.
      if (this.currentSong && !this.ambience && !this.fileMusic && !SYNTH_MUSIC) this.startAmbience();
    } catch {
      this.ctx = undefined;
    }
  }

  get muted(): boolean {
    return this.settings.muted;
  }

  get musicVolume(): number {
    return this.settings.music;
  }

  get sfxVolume(): number {
    return this.settings.sfx;
  }

  toggleMute(): boolean {
    this.settings.muted = !this.settings.muted;
    this.persist();
    return this.settings.muted;
  }

  setMusicVolume(v: number): void {
    this.settings.music = Phaser.Math.Clamp(v, 0, 1);
    this.persist();
  }

  setSfxVolume(v: number): void {
    this.settings.sfx = Phaser.Math.Clamp(v, 0, 1);
    this.persist();
  }

  private persist(): void {
    this.applyVolumes();
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
  }

  private applyVolumes(): void {
    if (this.scene) this.scene.sound.mute = this.settings.muted;
    if (this.fileMusic && 'setVolume' in this.fileMusic) {
      (this.fileMusic as Phaser.Sound.WebAudioSound).setVolume(this.settings.music * 0.9);
    }
    if (!this.ctx || !this.master || !this.musicBus || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.settings.muted ? 0 : 0.6, now, 0.02);
    this.musicBus.gain.setTargetAtTime(this.settings.music * 0.35, now, 0.02);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx, now, 0.02);
  }

  /* --------------------------------------------------------------- sfx */

  play(key: SfxKey, options: { pitch?: number } = {}): void {
    if (this.settings.muted) return;
    // A preloaded file wins over the synth.
    const scene = this.scene;
    if (scene && scene.cache.audio.exists(`sfx-${key}`)) {
      try {
        scene.sound.play(`sfx-${key}`, {
          volume: this.settings.sfx * 0.8,
          rate: options.pitch ?? 1,
        });
        return;
      } catch {
        // fall through to synth
      }
    }
    const p = options.pitch ?? 1;
    const notes = SFX[key]?.(p);
    if (notes) this.tones(notes, this.sfxBus);
  }

  private tones(notes: Note[], bus?: GainNode): void {
    const ctx = this.ctx;
    if (!ctx || !bus) return;
    const start = ctx.currentTime + 0.005;
    for (const n of notes) {
      if (n.f <= 0) continue;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.wave ?? 'square';
      const t0 = start + n.t;
      osc.frequency.setValueAtTime(n.f, t0);
      if (n.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, n.slide), t0 + n.d);
      const vol = (n.vol ?? 0.25) * 0.5;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.d);
      osc.connect(gain).connect(bus);
      osc.start(t0);
      osc.stop(t0 + n.d + 0.02);
    }
  }

  private noise(duration: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || this.settings.muted) return;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.buffer = buffer;
    src.connect(gain).connect(this.sfxBus);
    src.start();
  }

  /** Short noise burst (explosions, glitches). */
  crunch(): void {
    this.noise(0.18, 0.25);
  }

  /* ------------------------------------------------------------- music */
  // Background music only plays from files in src/assets/audio/music/.

  playMusic(key: MusicKey): void {
    if (this.currentSong === key) return;
    this.stopMusic();
    this.currentSong = key;

    const scene = this.scene;
    // Tracks without their own file borrow a related one (see MUSIC_FALLBACK).
    const fileKey = [key, MUSIC_FALLBACK[key]].find((k) => k && scene?.cache.audio.exists(`music-${k}`));
    if (scene && fileKey) {
      try {
        this.fileMusic = scene.sound.add(`music-${fileKey}`, {
          loop: true,
          volume: this.settings.music * 0.9,
        });
        this.fileMusic.play();
        return;
      } catch {
        this.fileMusic = undefined;
      }
    }

    // No file for this track: natural ambience instead of music. The synth
    // tracks below are kept for anyone who wants them (SYNTH_MUSIC = true).
    if (!SYNTH_MUSIC) {
      this.startAmbience();
      return;
    }
    if (!this.ctx) return;
    this.step = 0;
    this.nextBeatTime = this.ctx.currentTime + 0.1;
    this.songTimer = window.setInterval(() => this.scheduleMusic(), 50);
  }

  private startAmbience(): void {
    if (!this.ctx || !this.musicBus || !this.currentSong) return;
    this.ambience = new Ambience(this.ctx, this.musicBus, this.currentSong);
  }

  stopMusic(): void {
    this.ambience?.stop();
    this.ambience = undefined;
    if (this.songTimer !== undefined) window.clearInterval(this.songTimer);
    this.songTimer = undefined;
    this.fileMusic?.stop();
    this.fileMusic?.destroy();
    this.fileMusic = undefined;
    this.currentSong = undefined;
  }

  /** Lookahead scheduler: queue notes ~150 ms ahead of the audio clock. */
  private scheduleMusic(): void {
    const ctx = this.ctx;
    const key = this.currentSong;
    if (!ctx || !key || !this.musicBus) return;
    const song = SONGS[key];
    const stepDur = 60 / song.bpm / 2; // eighth notes
    while (this.nextBeatTime < ctx.currentTime + 0.15) {
      const t = this.nextBeatTime - ctx.currentTime;
      const s = this.step;
      const bar = Math.floor(s / 8) % song.bass.length;
      const bassNote = song.bass[bar] ?? 45;
      // bass on every beat, octave hop on off-beats
      if (s % 2 === 0) {
        this.tones(
          [{ f: midi(bassNote - 12 + (s % 4 === 2 ? 12 : 0)), t, d: stepDur * 1.6, wave: 'triangle', vol: 0.55 }],
          this.musicBus,
        );
      }
      const lead = song.lead[s % song.lead.length] ?? 0;
      if (lead > 0) {
        this.tones([{ f: midi(lead), t, d: stepDur * 0.9, wave: song.wave, vol: 0.16 }], this.musicBus);
      }
      // hat
      if (s % 2 === 1) this.tones([{ f: 9000, t, d: 0.03, wave: 'square', vol: 0.03 }], this.musicBus);
      this.nextBeatTime += stepDur;
      this.step += 1;
    }
  }
}

const SFX: Record<SfxKey, (p: number) => Note[]> = {
  jump: (p) => [{ f: 320 * p, t: 0, d: 0.14, slide: 640 * p, wave: 'square', vol: 0.18 }],
  land: () => [{ f: 140, t: 0, d: 0.06, slide: 70, wave: 'triangle', vol: 0.25 }],
  coin: (p) => [
    { f: 988 * p, t: 0, d: 0.06, wave: 'square', vol: 0.16 },
    { f: 1319 * p, t: 0.05, d: 0.12, wave: 'square', vol: 0.16 },
  ],
  stomp: () => [
    { f: 220, t: 0, d: 0.12, slide: 60, wave: 'square', vol: 0.3 },
    { f: 660, t: 0.02, d: 0.08, slide: 1200, wave: 'triangle', vol: 0.15 },
  ],
  hurt: () => [{ f: 400, t: 0, d: 0.25, slide: 90, wave: 'sawtooth', vol: 0.25 }],
  die: () => [
    { f: 523, t: 0, d: 0.12, wave: 'square', vol: 0.2 },
    { f: 392, t: 0.12, d: 0.12, wave: 'square', vol: 0.2 },
    { f: 262, t: 0.24, d: 0.35, slide: 80, wave: 'square', vol: 0.22 },
  ],
  spring: () => [{ f: 200, t: 0, d: 0.3, slide: 1200, wave: 'triangle', vol: 0.3 }],
  dash: () => [
    { f: 1400, t: 0, d: 0.16, slide: 200, wave: 'sawtooth', vol: 0.14 },
    { f: 700, t: 0, d: 0.12, slide: 2000, wave: 'square', vol: 0.06 },
  ],
  switch: () => [
    { f: 300, t: 0, d: 0.05, wave: 'square', vol: 0.2 },
    { f: 600, t: 0.06, d: 0.05, wave: 'square', vol: 0.2 },
    { f: 450, t: 0.12, d: 0.08, wave: 'square', vol: 0.2 },
  ],
  checkpoint: () => [
    { f: 523, t: 0, d: 0.1, wave: 'triangle', vol: 0.25 },
    { f: 659, t: 0.08, d: 0.1, wave: 'triangle', vol: 0.25 },
    { f: 784, t: 0.16, d: 0.2, wave: 'triangle', vol: 0.25 },
  ],
  fragment: () => [
    { f: 784, t: 0, d: 0.1, wave: 'square', vol: 0.16 },
    { f: 988, t: 0.08, d: 0.1, wave: 'square', vol: 0.16 },
    { f: 1175, t: 0.16, d: 0.1, wave: 'square', vol: 0.16 },
    { f: 1568, t: 0.24, d: 0.3, wave: 'square', vol: 0.16 },
  ],
  life: () => [
    { f: 523, t: 0, d: 0.1, wave: 'triangle', vol: 0.25 },
    { f: 784, t: 0.1, d: 0.1, wave: 'triangle', vol: 0.25 },
    { f: 1047, t: 0.2, d: 0.25, wave: 'triangle', vol: 0.25 },
  ],
  win: () => [
    { f: 523, t: 0, d: 0.12, wave: 'square', vol: 0.18 },
    { f: 659, t: 0.12, d: 0.12, wave: 'square', vol: 0.18 },
    { f: 784, t: 0.24, d: 0.12, wave: 'square', vol: 0.18 },
    { f: 1047, t: 0.36, d: 0.45, wave: 'square', vol: 0.2 },
    { f: 262, t: 0.36, d: 0.45, wave: 'triangle', vol: 0.3 },
  ],
  select: () => [{ f: 660, t: 0, d: 0.05, wave: 'square', vol: 0.1 }],
  confirm: () => [
    { f: 660, t: 0, d: 0.06, wave: 'square', vol: 0.14 },
    { f: 990, t: 0.06, d: 0.1, wave: 'square', vol: 0.14 },
  ],
  oracle: () => [
    { f: 1200, t: 0, d: 0.05, wave: 'sine', vol: 0.15 },
    { f: 1600, t: 0.05, d: 0.05, wave: 'sine', vol: 0.12 },
    { f: 1400, t: 0.1, d: 0.08, wave: 'sine', vol: 0.1 },
  ],
  'boss-hit': () => [
    { f: 120, t: 0, d: 0.3, slide: 40, wave: 'sawtooth', vol: 0.35 },
    { f: 900, t: 0, d: 0.15, slide: 300, wave: 'square', vol: 0.15 },
  ],
  'boss-shot': () => [{ f: 900, t: 0, d: 0.18, slide: 300, wave: 'sawtooth', vol: 0.1 }],
  'boss-intro': () => [{ f: 80, t: 0, d: 1.2, slide: 40, wave: 'sawtooth', vol: 0.12 }],
};

export const audio = new AudioSystem();
