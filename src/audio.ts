import { settings, saveSettings } from './i18n';

/** Procedural sound: everything is synthesized with WebAudio – no audio files needed. */

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export type Voice = 'poly' | 'pi' | 'tortuga' | 'egon' | 'oktavia' | 'minusbart' | 'ip' | 'penny' | 'espadon' | 'narrator';

// Calypso loop: 8 bars, steps are 16th notes. [bar, step, midi, durationInSteps]
const MELODY: [number, number, number, number][] = [
  [0, 0, 76, 2], [0, 2, 79, 2], [0, 4, 81, 2], [0, 6, 79, 2], [0, 8, 76, 4], [0, 12, 72, 2], [0, 14, 74, 2],
  [1, 0, 77, 2], [1, 2, 81, 2], [1, 4, 84, 4], [1, 8, 81, 2], [1, 10, 77, 2], [1, 12, 81, 4],
  [2, 0, 79, 2], [2, 2, 83, 2], [2, 4, 86, 2], [2, 6, 83, 2], [2, 8, 79, 4], [2, 12, 77, 2], [2, 14, 76, 2],
  [3, 0, 76, 4], [3, 4, 72, 2], [3, 6, 76, 2], [3, 8, 79, 8],
  [4, 0, 84, 2], [4, 2, 83, 2], [4, 4, 81, 2], [4, 6, 79, 2], [4, 8, 81, 2], [4, 10, 79, 2], [4, 12, 76, 4],
  [5, 0, 77, 2], [5, 2, 79, 2], [5, 4, 81, 4], [5, 8, 84, 2], [5, 10, 81, 2], [5, 12, 77, 4],
  [6, 0, 74, 2], [6, 2, 77, 2], [6, 4, 79, 2], [6, 6, 83, 2], [6, 8, 86, 2], [6, 10, 83, 2], [6, 12, 79, 4],
  [7, 0, 84, 6], [7, 6, 79, 2], [7, 8, 76, 2], [7, 10, 74, 2], [7, 12, 72, 4],
];
const CHORDS = [
  [48, 52, 55], [53, 57, 60], [55, 59, 62], [48, 52, 55],
  [48, 52, 55], [53, 57, 60], [55, 59, 62, 65], [48, 52, 55],
];
const ROOTS = [36, 41, 43, 36, 36, 41, 43, 36];
const BPM = 112;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private ambBus!: GainNode;
  private noise!: AudioBuffer;
  private musicTimer: number | null = null;
  private nextTime = 0;
  private seqStep = 0;
  private gullTimer: number | null = null;

  /** Must be called from a user gesture (browser autoplay rules). */
  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      const comp = this.ctx.createDynamicsCompressor();
      comp.connect(this.ctx.destination);
      this.master = this.gain(settings.muted ? 0 : 0.8, comp);
      this.sfxBus = this.gain(0.6, this.master);
      this.musicBus = this.gain(settings.music ? 0.2 : 0, this.master);
      this.ambBus = this.gain(0.22, this.master);
      this.noise = this.makeNoise();
      this.startAmbience();
      this.startMusic();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get muted(): boolean {
    return settings.muted;
  }

  setMuted(m: boolean): void {
    settings.muted = m;
    saveSettings();
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  setMusic(on: boolean): void {
    settings.music = on;
    saveSettings();
    if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? 0.2 : 0, this.ctx.currentTime, 0.1);
  }

  // ---------- building blocks ----------

  private gain(v: number, dest: AudioNode): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = v;
    g.connect(dest);
    return g;
  }

  private makeNoise(): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private tone(
    t: number,
    freq: number,
    dur: number,
    opts: { type?: OscillatorType; vol?: number; attack?: number; slideTo?: number; dest?: AudioNode } = {},
  ): void {
    const ctx = this.ctx!;
    const { type = 'sine', vol = 0.3, attack = 0.005, slideTo, dest = this.sfxBus } = opts;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseBurst(
    t: number,
    dur: number,
    opts: { vol?: number; type?: BiquadFilterType; freq?: number; freqTo?: number; q?: number; dest?: AudioNode } = {},
  ): void {
    const ctx = this.ctx!;
    const { vol = 0.3, type = 'bandpass', freq = 1000, freqTo, q = 1, dest = this.sfxBus } = opts;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * Math.max(0, 1.9 - dur));
    src.stop(t + dur + 0.05);
  }

  private get now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  // ---------- sound effects ----------

  click(): void {
    if (!this.ready()) return;
    this.tone(this.now, 900, 0.05, { type: 'triangle', vol: 0.15 });
  }

  correct(): void {
    if (!this.ready()) return;
    const t = this.now;
    [72, 76, 79, 84].forEach((m, i) => this.steel(t + i * 0.08, m, 0.3, 0.35, this.sfxBus));
  }

  wrong(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 220, 0.18, { type: 'square', vol: 0.08, slideTo: 200 });
    this.tone(t + 0.2, 180, 0.3, { type: 'square', vol: 0.08, slideTo: 150 });
  }

  coin(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 988, 0.08, { type: 'square', vol: 0.07 });
    this.tone(t + 0.08, 1319, 0.25, { type: 'square', vol: 0.07 });
  }

  step(): void {
    if (!this.ready()) return;
    this.noiseBurst(this.now, 0.07, { vol: 0.05, type: 'lowpass', freq: 700 });
  }

  plank(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 140 + Math.random() * 30, 0.12, { type: 'triangle', vol: 0.18 });
    this.noiseBurst(t, 0.05, { vol: 0.05, freq: 2000 });
  }

  splash(): void {
    if (!this.ready()) return;
    this.noiseBurst(this.now, 0.6, { vol: 0.35, freq: 400, freqTo: 2500, q: 0.7 });
  }

  squawk(): void {
    if (!this.ready()) return;
    const t = this.now;
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(1100, t);
    o.frequency.linearRampToValueAtTime(1700, t + 0.06);
    o.frequency.linearRampToValueAtTime(900, t + 0.22);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    f.Q.value = 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(f).connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.3);
  }

  pickup(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 500, 0.25, { type: 'triangle', vol: 0.2, slideTo: 1200 });
    this.steel(t + 0.2, 84, 0.4, 0.3, this.sfxBus);
  }

  hammer(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 110, 0.15, { type: 'sine', vol: 0.4, slideTo: 60 });
    this.noiseBurst(t, 0.06, { vol: 0.2, freq: 3000 });
  }

  creak(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 90, 0.7, { type: 'sawtooth', vol: 0.06, slideTo: 140, attack: 0.1 });
  }

  whoosh(): void {
    if (!this.ready()) return;
    this.noiseBurst(this.now, 0.5, { vol: 0.2, freq: 300, freqTo: 3000, q: 1.5 });
  }

  /** A dart cutting through the air. */
  swish(): void {
    if (!this.ready()) return;
    this.noiseBurst(this.now, 0.22, { vol: 0.1, freq: 1400, freqTo: 4200, q: 2.2 });
  }

  /** A dart thudding into the board. */
  dart(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.noiseBurst(t, 0.05, { vol: 0.22, type: 'lowpass', freq: 1600 });
    this.tone(t, 260, 0.08, { type: 'triangle', vol: 0.22, slideTo: 150 });
  }

  fanfare(): void {
    if (!this.ready()) return;
    const t = this.now;
    const notes = [72, 76, 79, 84, 79, 84, 88];
    notes.forEach((m, i) => this.steel(t + i * 0.13, m, i === notes.length - 1 ? 1.2 : 0.3, 0.35, this.sfxBus));
  }

  /** Wood splintering (the raft breaks up on the coral). */
  krack(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.noiseBurst(t, 0.12, { vol: 0.5, freq: 1800, q: 0.8 });
    this.tone(t, 160, 0.25, { type: 'square', vol: 0.1, slideTo: 60 });
    for (let i = 0; i < 4; i++) this.noiseBurst(t + 0.06 + i * 0.05 + Math.random() * 0.03, 0.05, { vol: 0.25, freq: 2500 + Math.random() * 1500, q: 2 });
    this.noiseBurst(t + 0.05, 0.6, { vol: 0.15, type: 'lowpass', freq: 600 });
  }

  /** A cannon shot. */
  boom(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 90, 0.5, { type: 'sine', vol: 0.6, slideTo: 35 });
    this.noiseBurst(t, 0.7, { vol: 0.5, type: 'lowpass', freq: 1200, freqTo: 150, q: 0.5 });
    this.noiseBurst(t, 0.08, { vol: 0.3, type: 'highpass', freq: 2500 });
  }

  /** A big explosion with falling rubble. */
  blast(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 70, 1.4, { type: 'sine', vol: 0.7, slideTo: 25 });
    this.noiseBurst(t, 1.6, { vol: 0.6, type: 'lowpass', freq: 2000, freqTo: 100, q: 0.4 });
    for (let i = 0; i < 6; i++) this.noiseBurst(t + 0.3 + i * 0.12 + Math.random() * 0.1, 0.15, { vol: 0.15, freq: 300 + Math.random() * 600 });
  }

  /** A firework rocket whistling up. */
  rocket(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.noiseBurst(t, 1, { vol: 0.07, freq: 900, freqTo: 3600, q: 3 });
    this.tone(t, 1100, 1, { vol: 0.03, slideTo: 2600, attack: 0.25 });
  }

  /** A firework bursting, with crackling sparks. */
  firework(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 110, 0.45, { vol: 0.35, slideTo: 40 });
    this.noiseBurst(t, 0.5, { vol: 0.3, type: 'lowpass', freq: 1500, freqTo: 200, q: 0.5 });
    for (let i = 0; i < 10; i++) this.noiseBurst(t + 0.25 + i * 0.07 + Math.random() * 0.05, 0.03, { vol: 0.08, type: 'highpass', freq: 3000 + Math.random() * 3000 });
  }

  /** Bubbles rising. */
  bubbles(n = 6): void {
    if (!this.ready()) return;
    const t = this.now;
    for (let i = 0; i < n; i++) {
      const f = 300 + Math.random() * 500;
      this.tone(t + i * 0.07 + Math.random() * 0.05, f, 0.08, { vol: 0.12, slideTo: f * 2.2 });
    }
  }

  /** Shimmering bells: Madame Oktavia's magic. */
  magic(): void {
    if (!this.ready()) return;
    const t = this.now;
    [79, 83, 86, 90, 95].forEach((m, i) => this.steel(t + i * 0.06, m, 0.9, 0.12, this.sfxBus));
    this.noiseBurst(t, 1.2, { vol: 0.05, type: 'highpass', freq: 7000 });
  }

  /** Metal clank: the crane chain or the diving bell. */
  clank(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.tone(t, 620, 0.35, { type: 'triangle', vol: 0.12, slideTo: 590 });
    this.tone(t, 1530, 0.25, { vol: 0.06 });
    this.noiseBurst(t, 0.04, { vol: 0.2, freq: 4000 });
  }

  /** Talking gibberish, Animal-Crossing style. */
  voice(v: Voice): void {
    if (!this.ready()) return;
    const t = this.now;
    const r = Math.random();
    switch (v) {
      case 'poly':
        this.tone(t, 150 + r * 60, 0.07, { type: 'square', vol: 0.05 });
        break;
      case 'pi':
        this.tone(t, 900 + r * 400, 0.05, { type: 'sawtooth', vol: 0.03, slideTo: 1200 + r * 300 });
        break;
      case 'tortuga':
        this.tone(t, 95 + r * 30, 0.1, { type: 'triangle', vol: 0.12 });
        break;
      case 'egon':
        // a grumble that rings a little inside the helmet
        this.tone(t, 170 + r * 50, 0.07, { type: 'sawtooth', vol: 0.035, slideTo: 140 + r * 40 });
        this.tone(t, 1100 + r * 200, 0.05, { type: 'sine', vol: 0.012 });
        break;
      case 'oktavia':
        this.tone(t, 480 + r * 160, 0.12, { type: 'sine', vol: 0.06, attack: 0.02, slideTo: 380 + r * 260 });
        this.tone(t, 240 + r * 80, 0.12, { type: 'triangle', vol: 0.025, attack: 0.02 });
        break;
      case 'minusbart':
        // a gruff growl that falls away, a bit of rasp on top
        this.tone(t, 135 + r * 55, 0.09, { type: 'square', vol: 0.04, slideTo: 100 + r * 25 });
        this.noiseBurst(t, 0.05, { vol: 0.035, freq: 900 });
        break;
      case 'ip':
        // Pi backwards: the squawk slides down instead of up
        this.tone(t, 1300 + r * 300, 0.05, { type: 'sawtooth', vol: 0.03, slideTo: 800 + r * 200 });
        break;
      case 'penny':
        // warm and a little nasal (it all comes through the pouch)
        this.tone(t, 320 + r * 120, 0.07, { type: 'triangle', vol: 0.08, slideTo: 380 + r * 120 });
        this.tone(t, 640 + r * 240, 0.07, { type: 'square', vol: 0.012 });
        break;
      case 'espadon':
        // a haughty rising tone, now and then a bubble
        this.tone(t, 250 + r * 90, 0.1, { type: 'triangle', vol: 0.08, attack: 0.015, slideTo: 330 + r * 70 });
        if (r < 0.25) this.tone(t + 0.05, 1500, 0.04, { type: 'sine', vol: 0.02, slideTo: 2300 });
        break;
      default:
        this.tone(t, 400 + r * 80, 0.04, { type: 'sine', vol: 0.04 });
    }
  }

  // ---------- music & ambience ----------

  private steel(t: number, midi: number, dur: number, vol: number, dest: AudioNode): void {
    const ctx = this.ctx!;
    const f = mtof(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25 + dur * 0.7);
    g.connect(dest);
    const partials: [number, number][] = [[1, 1], [2, 0.42], [3.01, 0.16]];
    for (const [mul, amp] of partials) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mul;
      const pg = ctx.createGain();
      pg.gain.value = amp;
      o.connect(pg).connect(g);
      o.start(t);
      o.stop(t + 0.3 + dur * 0.7);
    }
  }

  private startMusic(): void {
    const ctx = this.ctx!;
    this.nextTime = ctx.currentTime + 0.3;
    this.seqStep = 0;
    const tick = () => {
      if (!this.ctx) return;
      const s16 = 60 / BPM / 4;
      while (this.nextTime < this.ctx.currentTime + 0.25) {
        if (this.ctx.state === 'running' && settings.music && !settings.muted) this.playStep(this.seqStep, this.nextTime, s16);
        this.nextTime += s16;
        this.seqStep = (this.seqStep + 1) % 128;
      }
    };
    this.musicTimer = window.setInterval(tick, 40);
  }

  private playStep(step: number, t: number, s16: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    for (const [b, st, midi, d] of MELODY) if (b === bar && st === s) this.steel(t, midi, d * s16, 0.18, this.musicBus);
    const root = ROOTS[bar];
    const bass: [number, number, number][] = [[0, 0, 3], [6, 0, 2], [8, 7, 3], [12, 12, 2], [14, 7, 2]];
    for (const [st, iv, d] of bass) if (st === s) this.tone(t, mtof(root + iv), d * s16 + 0.05, { type: 'triangle', vol: 0.35, dest: this.musicBus });
    if (s % 4 === 2) for (const m of CHORDS[bar]) this.tone(t, mtof(m + 12), 0.12, { type: 'triangle', vol: 0.05, dest: this.musicBus });
    this.noiseBurst(t, 0.04, { vol: s % 2 === 0 ? 0.05 : 0.025, type: 'highpass', freq: 6000, dest: this.musicBus });
  }

  private startAmbience(): void {
    const ctx = this.ctx!;
    // Brown-ish noise for the surf.
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const swell = ctx.createGain();
    swell.gain.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.35;
    lfo.connect(lfoGain).connect(swell.gain);
    src.connect(lp).connect(swell).connect(this.ambBus);
    src.start();
    lfo.start();
    const gull = () => {
      this.gull();
      this.gullTimer = window.setTimeout(gull, 9000 + Math.random() * 16000);
    };
    this.gullTimer = window.setTimeout(gull, 5000);
  }

  /** A gull's cry, far off by default; `near` (0–1) for one taking off close by. */
  gull(near = 0): void {
    if (!this.ready()) return;
    const t = this.now;
    const base = 1300 + Math.random() * 400;
    const vol = 0.025 + 0.07 * near;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
      this.tone(t + i * 0.28, base, 0.22, { type: 'sine', vol, slideTo: base * 0.7, dest: this.ambBus });
      if (near > 0.3) this.tone(t + i * 0.28, base * 2.02, 0.16, { type: 'triangle', vol: vol * 0.25, slideTo: base * 1.3, dest: this.ambBus });
    }
  }

  /** A fish (or a dolphin) dipping into the sea; `near` (0–1) sets how close. */
  plop(near = 1, big = false): void {
    if (!this.ready() || near <= 0) return;
    const t = this.now;
    const vol = (big ? 0.16 : 0.08) * near;
    this.tone(t, (big ? 380 : 620) + Math.random() * 160, big ? 0.16 : 0.1, { type: 'sine', vol, slideTo: big ? 120 : 190, dest: this.ambBus });
    this.noiseBurst(t, big ? 0.32 : 0.16, { vol: vol * 0.9, type: 'bandpass', freq: big ? 900 : 1600, freqTo: 350, q: 0.7, dest: this.ambBus });
  }

  /** A dolphin's whistle and a few clicks. */
  dolphin(near = 1): void {
    if (!this.ready() || near <= 0) return;
    const t = this.now;
    const f = 1700 + Math.random() * 500;
    const vol = 0.035 * near;
    this.tone(t, f, 0.22, { type: 'sine', vol, slideTo: f * 1.7, dest: this.ambBus });
    this.tone(t + 0.22, f * 1.7, 0.18, { type: 'sine', vol, slideTo: f * 1.15, dest: this.ambBus });
    for (let i = 0; i < 4; i++) this.noiseBurst(t + 0.48 + i * 0.05, 0.02, { vol: vol * 0.8, type: 'highpass', freq: 3500, dest: this.ambBus });
  }

  dispose(): void {
    if (this.musicTimer) clearInterval(this.musicTimer);
    if (this.gullTimer) clearTimeout(this.gullTimer);
    void this.ctx?.close();
    this.ctx = null;
  }
}

export const audio = new AudioEngine();
