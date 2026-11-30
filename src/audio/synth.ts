// Procedural Web Audio voices: every sound event can be synthesised, so the game
// sounds right with zero audio files. Each voice renders into `out` starting at time `t`.
// Works on AudioContext and OfflineAudioContext (used to render auditions).
import type { SoundEvent } from './soundbank';

export interface VoiceOptions {
  /** Pitch multiplier (1 = nominal). */
  readonly pitch: number;
  /** Variant index; voices use it to vary timbre deterministically. */
  readonly variant: number;
}

type Voice = (ctx: BaseAudioContext, out: AudioNode, t: number, o: VoiceOptions) => void;

// ---------- Building blocks ----------

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

/** 2 s of white noise per context (cached). */
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 0x9e3779b9;
    for (let i = 0; i < d.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      d[i] = ((seed >>> 0) / 4294967296) * 2 - 1;
    }
    noiseCache.set(ctx, buf);
  }
  return buf;
}

/** Attack-decay envelope on a gain param (exponential decay to silence). */
function envelope(g: AudioParam, t: number, attack: number, peak: number, decay: number): void {
  g.setValueAtTime(0.0001, t);
  g.linearRampToValueAtTime(peak, t + Math.max(0.001, attack));
  g.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

interface NoiseOpts {
  type: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  gain: number;
  attack?: number;
}

/** Filtered noise burst. */
function noise(ctx: BaseAudioContext, out: AudioNode, t: number, dur: number, o: NoiseOpts): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = o.type;
  f.frequency.setValueAtTime(o.freq, t);
  if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + dur);
  f.Q.value = o.q ?? 0.8;
  const g = ctx.createGain();
  envelope(g.gain, t, o.attack ?? 0.002, o.gain, dur);
  src.connect(f).connect(g).connect(out);
  const offset = (t * 7.31) % 1.5; // decorrelate overlapping bursts
  src.start(t, offset, dur + 0.05);
}

interface ToneOpts {
  type?: OscillatorType;
  freqEnd?: number;
  gain: number;
  attack?: number;
}

function tone(ctx: BaseAudioContext, out: AudioNode, t: number, freq: number, dur: number, o: ToneOpts): void {
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t + dur);
  const g = ctx.createGain();
  envelope(g.gain, t, o.attack ?? 0.003, o.gain, dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + (o.attack ?? 0.003) + dur + 0.05);
}

/** Two-operator FM bell: warm, short, never harsh. */
export function fmBell(ctx: BaseAudioContext, out: AudioNode, t: number, freq: number, dur: number, gain: number, ratio = 3.5, index = 2): void {
  const car = ctx.createOscillator();
  car.frequency.value = freq;
  const mod = ctx.createOscillator();
  mod.frequency.value = freq * ratio;
  const modGain = ctx.createGain();
  modGain.gain.setValueAtTime(freq * index, t);
  modGain.gain.exponentialRampToValueAtTime(freq * 0.05, t + dur * 0.6);
  mod.connect(modGain).connect(car.frequency);
  const g = ctx.createGain();
  envelope(g.gain, t, 0.004, gain, dur);
  car.connect(g).connect(out);
  car.start(t);
  mod.start(t);
  car.stop(t + dur + 0.1);
  mod.stop(t + dur + 0.1);
}

/** Soft brass-like chord: saw through an enveloped low-pass. */
function brass(ctx: BaseAudioContext, out: AudioNode, t: number, freqs: number[], dur: number, gain: number): void {
  for (const [i, f] of freqs.entries()) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = f;
    osc.detune.value = (i % 2 ? 1 : -1) * 6;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.7;
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(2600, t + 0.12);
    lp.frequency.exponentialRampToValueAtTime(900, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.06 + i * 0.02);
    g.gain.setValueAtTime(gain, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp).connect(g).connect(out);
    osc.start(t + i * 0.02);
    osc.stop(t + dur + 0.05);
  }
}

/** Distant crowd murmur: band-passed noise with a slow, uneven swell. */
function murmur(ctx: BaseAudioContext, out: AudioNode, t: number, dur: number, gain: number): void {
  for (const [freq, q] of [[420, 0.9], [900, 1.2]] as const) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + dur * 0.3);
    g.gain.linearRampToValueAtTime(gain * 0.7, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, (freq / 1000) % 1.5);
    src.stop(t + dur + 0.05);
  }
}

/** A single clay-chip click; `variant` shifts the resonances so repeats never sound identical. */
function clack(ctx: BaseAudioContext, out: AudioNode, t: number, pitch: number, variant: number, level = 1): void {
  const f1 = (2650 + (variant % 7) * 160) * pitch;
  tone(ctx, out, t, f1, 0.045, { gain: 0.2 * level });
  tone(ctx, out, t, f1 * 1.47, 0.03, { gain: 0.1 * level });
  noise(ctx, out, t, 0.014, { type: 'highpass', freq: 4500 * pitch, gain: 0.32 * level });
}

const C = (semis: number) => 261.63 * 2 ** (semis / 12); // C4-relative pitch

// ---------- Voices ----------

export const VOICES: Record<SoundEvent, Voice> = {
  'card.slide': (ctx, out, t, { pitch }) => noise(ctx, out, t, 0.24, { type: 'bandpass', freq: 2600 * pitch, freqEnd: 900 * pitch, q: 0.7, gain: 0.32, attack: 0.03 }),
  'card.tap': (ctx, out, t, { pitch }) => {
    noise(ctx, out, t, 0.05, { type: 'lowpass', freq: 1600 * pitch, gain: 0.45 });
    tone(ctx, out, t, 190 * pitch, 0.06, { freqEnd: 120 * pitch, gain: 0.22 });
  },
  'card.flip': (ctx, out, t, { pitch, variant }) => {
    noise(ctx, out, t, 0.07, { type: 'highpass', freq: (2800 + variant * 150) * pitch, gain: 0.42 });
    noise(ctx, out, t + 0.035, 0.05, { type: 'bandpass', freq: 1300 * pitch, q: 1.2, gain: 0.24 });
  },
  'card.peek': (ctx, out, t, { pitch }) => noise(ctx, out, t, 0.06, { type: 'bandpass', freq: 4600 * pitch, q: 2, gain: 0.22 }),
  'card.fold': (ctx, out, t, { pitch }) => {
    VOICES['card.slide'](ctx, out, t, { pitch, variant: 0 });
    VOICES['card.slide'](ctx, out, t + 0.05, { pitch: pitch * 0.93, variant: 1 });
  },
  'chip.clack': (ctx, out, t, { pitch, variant }) => clack(ctx, out, t, pitch, variant),
  'chip.stack': (ctx, out, t, { pitch, variant }) => {
    [0, 0.034, 0.062, 0.086].forEach((dt, i) => clack(ctx, out, t + dt, pitch * (1 + i * 0.015), variant + i, 1 - i * 0.18));
  },
  'chip.rake': (ctx, out, t, { pitch, variant }) => {
    noise(ctx, out, t, 0.5, { type: 'lowpass', freq: 1100 * pitch, freqEnd: 500 * pitch, gain: 0.22, attack: 0.08 });
    for (let i = 0; i < 5; i++) clack(ctx, out, t + 0.06 + i * 0.07, pitch * 0.95, variant + i, 0.45);
  },
  'table.knock': (ctx, out, t, { pitch }) => {
    for (const dt of [0, 0.13]) {
      tone(ctx, out, t + dt, 105 * pitch, 0.09, { freqEnd: 80 * pitch, gain: 0.55 });
      noise(ctx, out, t + dt, 0.04, { type: 'lowpass', freq: 800 * pitch, gain: 0.35 });
    }
  },
  'ui.press': (ctx, out, t, { pitch }) => {
    tone(ctx, out, t, 1400 * pitch, 0.03, { freqEnd: 1050 * pitch, gain: 0.18 });
    noise(ctx, out, t, 0.01, { type: 'highpass', freq: 5000, gain: 0.08 });
  },
  'ui.hover': (ctx, out, t, { pitch }) => tone(ctx, out, t, 2300 * pitch, 0.02, { gain: 0.06 }),
  'shuffler.run': (ctx, out, t, { pitch }) => {
    // Motor: a low saw, amplitude-wobbled, through a low-pass.
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 92 * pitch;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.06);
    g.gain.setValueAtTime(0.11, t + 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 31;
    const wobbleDepth = ctx.createGain();
    wobbleDepth.gain.value = 0.04;
    wobble.connect(wobbleDepth).connect(g.gain);
    osc.connect(lp).connect(g).connect(out);
    osc.start(t);
    wobble.start(t);
    osc.stop(t + 1);
    wobble.stop(t + 1);
    // Riffle: fast grains of card noise.
    for (let i = 0; i < 26; i++) noise(ctx, out, t + 0.1 + i * 0.026, 0.02, { type: 'bandpass', freq: 3200 * pitch, q: 1.4, gain: 0.07 });
  },
  'shuffler.dispense': (ctx, out, t, { pitch }) => {
    tone(ctx, out, t, 620 * pitch, 0.018, { type: 'square', gain: 0.06 });
    noise(ctx, out, t, 0.03, { type: 'bandpass', freq: 2100 * pitch, q: 1.5, gain: 0.22 });
  },
  'tension.swell': (ctx, out, t) => {
    for (const f of [55, 82.5]) {
      const osc = ctx.createOscillator();
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 1.55);
    }
    noise(ctx, out, t, 1.4, { type: 'lowpass', freq: 220, gain: 0.05, attack: 0.6 });
  },
  'tension.heartbeat': (ctx, out, t) => {
    tone(ctx, out, t, 62, 0.14, { freqEnd: 40, gain: 0.7 });
    tone(ctx, out, t + 0.22, 55, 0.12, { freqEnd: 38, gain: 0.5 });
  },
  'stinger.winSmall': (ctx, out, t) => {
    fmBell(ctx, out, t, C(21), 0.9, 0.16); // A5
    fmBell(ctx, out, t + 0.09, C(28), 1.1, 0.13); // E6
  },
  'stinger.winMedium': (ctx, out, t) => {
    [C(24), C(28), C(31)].forEach((f, i) => fmBell(ctx, out, t + i * 0.08, f, 1.2, 0.14));
    brass(ctx, out, t, [C(0), C(4), C(7)], 0.8, 0.035);
  },
  'stinger.winBig': (ctx, out, t) => {
    brass(ctx, out, t, [C(-12), C(4), C(7), C(12)], 1.3, 0.05);
    brass(ctx, out, t + 0.35, [C(-7), C(5), C(9), C(14)], 1.4, 0.05);
    [C(24), C(28), C(31), C(36)].forEach((f, i) => fmBell(ctx, out, t + 0.1 + i * 0.07, f, 1.3, 0.1));
    murmur(ctx, out, t + 0.2, 2.4, 0.05);
  },
  'stinger.royal': (ctx, out, t) => {
    VOICES['stinger.winBig'](ctx, out, t, { pitch: 1, variant: 0 });
    brass(ctx, out, t + 0.9, [C(-7), C(5), C(9), C(17)], 1.8, 0.055);
    const penta = [0, 2, 4, 7, 9];
    for (let i = 0; i < 12; i++) fmBell(ctx, out, t + 0.9 + i * 0.11, C(24 + penta[i % 5]! + 12 * Math.floor(i / 5)), 1.4, 0.08);
    murmur(ctx, out, t + 0.6, 3.8, 0.07);
  },
  'stinger.noQualify': (ctx, out, t) => {
    fmBell(ctx, out, t, C(31), 1.3, 0.09, 2.01, 1.2); // G6, soft
    fmBell(ctx, out, t + 0.14, C(36), 1.4, 0.07, 2.01, 1.2); // C7
  },
  'stinger.push': (ctx, out, t) => {
    fmBell(ctx, out, t, C(19), 0.5, 0.09, 1.5, 1); // G5
    fmBell(ctx, out, t + 0.13, C(19), 0.6, 0.08, 1.5, 1);
  },
  'stinger.lose': (ctx, out, t) => noise(ctx, out, t, 0.55, { type: 'lowpass', freq: 600, freqEnd: 240, gain: 0.16, attack: 0.08 }),
};

/** Distant chip from another table, for the ambience bed. */
export function distantChip(ctx: BaseAudioContext, out: AudioNode, t: number, variant: number): void {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2200;
  lp.connect(out);
  const n = 1 + (variant % 3);
  for (let i = 0; i < n; i++) clack(ctx, lp, t + i * 0.04, 0.9, variant + i, 0.35);
}
