/**
 * Natural background ambience, generated live with the Web Audio API.
 *
 * No music and no samples: rain, wind, cave drips, thunder and a low city
 * hum are made from filtered noise, so nothing has to be downloaded or
 * licensed. Each world gets its own mix. It plays through the music bus, so
 * the pause menu's music volume and the M mute key control it.
 */

const AMBIENCE_GAIN = 6;

export type AmbienceKey = 'title' | 'world1' | 'world2' | 'world3' | 'boss' | 'lab';

interface Mix {
  rain?: number;
  wind?: number;
  hum?: number;
  drips?: number;
  thunder?: number;
  electric?: number;
}

/** Layer levels per track. 0 or missing = off. */
const MIXES: Record<AmbienceKey, Mix> = {
  title: { rain: 0.5, hum: 0.4, thunder: 0.3 },
  world1: { rain: 0.7, hum: 0.5, thunder: 0.35 }, // Neon Streets: night rain
  world2: { drips: 0.8, wind: 0.35, hum: 0.25 }, // Data Mines: dripping cave
  world3: { electric: 0.5, wind: 0.45, rain: 0.25 }, // Firewall Core: humming machines
  boss: { rain: 1, wind: 0.7, thunder: 1 }, // NULL: full storm
  lab: { wind: 0.4, electric: 0.25 },
};

export class Ambience {
  private readonly nodes: AudioNode[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly timers: number[] = [];
  private readonly out: GainNode;
  private white?: AudioBuffer;
  private brown?: AudioBuffer;

  constructor(
    private readonly ctx: AudioContext,
    destination: AudioNode,
    key: AmbienceKey,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(destination);
    // Fade in so scene changes don't click.
    // The music bus is quiet (tuned for chiptune), so ambience runs hotter.
    this.out.gain.linearRampToValueAtTime(AMBIENCE_GAIN, ctx.currentTime + 1.5);

    const mix = MIXES[key];
    if (mix.rain) this.rain(mix.rain);
    if (mix.wind) this.wind(mix.wind);
    if (mix.hum) this.hum(mix.hum);
    if (mix.drips) this.drips(mix.drips);
    if (mix.thunder) this.thunder(mix.thunder);
    if (mix.electric) this.electric(mix.electric);
  }

  stop(): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const id of this.timers) window.clearInterval(id);
    this.timers.length = 0;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0, t + 0.4);
    const sources = [...this.sources];
    const nodes = [...this.nodes, this.out];
    window.setTimeout(() => {
      for (const s of sources) {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      }
      for (const n of nodes) n.disconnect();
    }, 500);
  }

  /* ------------------------------------------------------------ helpers */

  private noiseBuffer(kind: 'white' | 'brown'): AudioBuffer {
    const cached = kind === 'white' ? this.white : this.brown;
    if (cached) return cached;
    const length = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') data[i] = w;
      else {
        last = (last + 0.02 * w) / 1.02;
        data[i] = last * 3.5;
      }
    }
    if (kind === 'white') this.white = buffer;
    else this.brown = buffer;
    return buffer;
  }

  /** Looping noise source → filter → gain → out. Returns the gain. */
  private noiseLayer(kind: 'white' | 'brown', filter: BiquadFilterType, freq: number, q: number, level: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer(kind);
    src.loop = true;
    src.loopStart = Math.random();
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = level;
    src.connect(f).connect(g).connect(this.out);
    src.start(0, Math.random() * 2);
    this.sources.push(src);
    this.nodes.push(f, g);
    return { filter: f, gain: g };
  }

  /** Slow sine LFO on an AudioParam. */
  private lfo(param: AudioParam, rate: number, depth: number): void {
    const osc = this.ctx.createOscillator();
    osc.frequency.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = depth;
    osc.connect(g).connect(param);
    osc.start();
    this.sources.push(osc);
    this.nodes.push(g);
  }

  private every(minMs: number, maxMs: number, fn: () => void): void {
    // Poll a little faster than the shortest gap and fire on a random schedule.
    let next = performance.now() + minMs * Math.random();
    const id = window.setInterval(() => {
      const now = performance.now();
      if (now < next) return;
      next = now + minMs + Math.random() * (maxMs - minMs);
      fn();
    }, 100);
    this.timers.push(id);
  }

  /** One-shot: filtered noise burst with an attack/decay envelope. */
  private burst(
    kind: 'white' | 'brown',
    filter: BiquadFilterType,
    freq: number,
    level: number,
    attack: number,
    decay: number,
  ): void {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(kind);
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random() * 2);
    src.stop(t + attack + decay + 0.1);
    src.onended = () => {
      f.disconnect();
      g.disconnect();
    };
  }

  /* ------------------------------------------------------------- layers */

  private rain(level: number): void {
    // Steady hiss plus a softer, darker body.
    this.noiseLayer('white', 'bandpass', 2800, 0.6, 0.06 * level);
    const body = this.noiseLayer('brown', 'lowpass', 900, 0.5, 0.12 * level);
    this.lfo(body.gain.gain, 0.09, 0.03 * level);
    // Individual drops on metal and glass.
    this.every(40, 160, () =>
      this.burst('white', 'highpass', 3000 + Math.random() * 4000, 0.05 * level * Math.random(), 0.002, 0.03),
    );
  }

  private wind(level: number): void {
    const w = this.noiseLayer('brown', 'bandpass', 500, 1.2, 0.18 * level);
    this.lfo(w.filter.frequency, 0.07, 260);
    this.lfo(w.gain.gain, 0.05, 0.08 * level);
  }

  private hum(level: number): void {
    // Distant city: low rumble of traffic and machines.
    this.noiseLayer('brown', 'lowpass', 160, 0.7, 0.22 * level);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 55;
    const g = this.ctx.createGain();
    g.gain.value = 0.012 * level;
    osc.connect(g).connect(this.out);
    osc.start();
    this.sources.push(osc);
    this.nodes.push(g);
  }

  private drips(level: number): void {
    // Cave drips: short pitched plinks with a little echo.
    const ctx = this.ctx;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.28;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.35;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(this.out);
    this.nodes.push(delay, feedback, wet);

    this.every(350, 1600, () => {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const f0 = 900 + Math.random() * 900;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.9, t + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07 * level, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(g);
      g.connect(this.out);
      g.connect(delay);
      osc.start(t);
      osc.stop(t + 0.15);
      osc.onended = () => g.disconnect();
    });
  }

  private thunder(level: number): void {
    // Rolling thunder every 10-28 seconds (more often in the boss storm).
    const [min, max] = level >= 1 ? [7000, 16000] : [12000, 28000];
    this.every(min, max, () => {
      this.burst('brown', 'lowpass', 180, 0.5 * level, 0.25, 2.8 + Math.random() * 2);
      if (Math.random() < 0.6) {
        window.setTimeout(() => this.burst('brown', 'lowpass', 260, 0.3 * level, 0.08, 1.6), 300);
      }
    });
  }

  private electric(level: number): void {
    // Mains hum and occasional crackle from the firewall machines.
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 50;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 220;
    const g = ctx.createGain();
    g.gain.value = 0.02 * level;
    osc.connect(f).connect(g).connect(this.out);
    osc.start();
    this.sources.push(osc);
    this.nodes.push(f, g);
    this.lfo(g.gain, 0.3, 0.006 * level);
    this.every(1500, 5000, () => {
      for (let i = 0; i < 3 + Math.floor(Math.random() * 4); i++) {
        window.setTimeout(
          () => this.burst('white', 'highpass', 2500, 0.06 * level, 0.001, 0.025),
          i * (20 + Math.random() * 50),
        );
      }
    });
  }
}
