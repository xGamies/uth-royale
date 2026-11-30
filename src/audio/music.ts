// Generative late-night lounge music: brushed drums, upright bass, Rhodes, and an
// erhu- or guzheng-like colour, in three loops that crossfade. Everything is synthesised; a bar is
// scheduled ahead of time, so it works live (lookahead scheduler) and offline (audition renders).
import { fmBell, noiseBuffer } from './synth';

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

interface Song {
  readonly name: string;
  readonly bpm: number;
  /** Chords as MIDI notes: root (bass register) + upper voicing. */
  readonly chords: readonly { root: number; voicing: readonly number[]; scale: readonly number[] }[];
  readonly colour: 'erhu' | 'guzheng' | 'none';
}

// Scales are MIDI notes in the lead register.
const C_MAJ_PENTA = [72, 74, 76, 79, 81, 84];
const A_MIN_PENTA = [69, 72, 74, 76, 79, 81];
const EB_MAJ_PENTA = [75, 77, 79, 82, 84, 87];

export const SONGS: readonly Song[] = [
  {
    name: 'Salon in C',
    bpm: 74,
    colour: 'none',
    chords: [
      { root: 38, voicing: [60, 65, 69, 72], scale: C_MAJ_PENTA }, // Dm9
      { root: 43, voicing: [59, 65, 69, 71], scale: C_MAJ_PENTA }, // G13
      { root: 36, voicing: [59, 64, 67, 71], scale: C_MAJ_PENTA }, // Cmaj9
      { root: 45, voicing: [61, 67, 70, 73], scale: C_MAJ_PENTA }, // A7(b9)
    ],
  },
  {
    name: 'Neon Rain (A minor)',
    bpm: 68,
    colour: 'erhu',
    chords: [
      { root: 45, voicing: [60, 64, 67, 71], scale: A_MIN_PENTA }, // Am9
      { root: 41, voicing: [60, 64, 69, 72], scale: A_MIN_PENTA }, // Fmaj7
      { root: 40, voicing: [59, 62, 65, 68], scale: A_MIN_PENTA }, // E7(b9)
      { root: 45, voicing: [60, 64, 67, 72], scale: A_MIN_PENTA }, // Am
    ],
  },
  {
    name: 'Harbour Lights (E♭)',
    bpm: 80,
    colour: 'guzheng',
    chords: [
      { root: 39, voicing: [62, 67, 70, 74], scale: EB_MAJ_PENTA }, // Ebmaj9
      { root: 36, voicing: [63, 67, 70, 74], scale: EB_MAJ_PENTA }, // Cm9
      { root: 41, voicing: [63, 68, 72, 75], scale: EB_MAJ_PENTA }, // Fm9
      { root: 46, voicing: [62, 68, 72, 74], scale: EB_MAJ_PENTA }, // Bb13
    ],
  },
];

/** Deterministic per-bar randomness so a loop varies but stays repeatable. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rhodes(ctx: BaseAudioContext, out: AudioNode, t: number, notes: readonly number[], dur: number, gain: number): void {
  for (const n of notes) fmBell(ctx, out, t, midi(n), dur, gain, 1, 1.3);
}

function bass(ctx: BaseAudioContext, out: AudioNode, t: number, note: number, dur: number, gain: number): void {
  const f = midi(note);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t);
  lp.frequency.exponentialRampToValueAtTime(300, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(gain * 0.35, t + 0.18);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(g).connect(out);
  for (const [type, mul, level] of [['triangle', 1, 1], ['sine', 0.5, 0.6]] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f * mul;
    const og = ctx.createGain();
    og.gain.value = level;
    o.connect(og).connect(lp);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

function brush(ctx: BaseAudioContext, out: AudioNode, t: number, dur: number, gain: number, freq = 3200): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 0.6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t, (t * 3.7) % 1.5, dur + 0.05);
}

function kick(ctx: BaseAudioContext, out: AudioNode, t: number, gain: number): void {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(70, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.2);
}

/** Bowed, nasal two-string fiddle colour: saw through a band-pass, slow attack, vibrato, glide in. */
function erhu(ctx: BaseAudioContext, out: AudioNode, t: number, note: number, from: number, dur: number, gain: number): void {
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(midi(from), t);
  o.frequency.exponentialRampToValueAtTime(midi(note), t + 0.12);
  const vib = ctx.createOscillator();
  vib.frequency.value = 5.6;
  const vibDepth = ctx.createGain();
  vibDepth.gain.setValueAtTime(0, t);
  vibDepth.gain.linearRampToValueAtTime(midi(note) * 0.012, t + dur * 0.5);
  vib.connect(vibDepth).connect(o.frequency);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1300;
  bp.Q.value = 1.3;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.18);
  g.gain.setValueAtTime(gain, t + dur * 0.75);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(bp).connect(g).connect(out);
  o.start(t);
  vib.start(t);
  o.stop(t + dur + 0.05);
  vib.stop(t + dur + 0.05);
}

/** Plucked zither colour: bright attack, quick decay, a small pitch bend down into the note. */
function guzheng(ctx: BaseAudioContext, out: AudioNode, t: number, note: number, gain: number): void {
  const f = midi(note);
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(f * 1.02, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(5000, t);
  lp.frequency.exponentialRampToValueAtTime(1200, t + 0.6);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  o.connect(lp).connect(g).connect(out);
  o.start(t);
  o.stop(t + 1.15);
}

/** Schedules one bar of `song` at time `t`; returns the bar length in seconds. */
export function scheduleBar(ctx: BaseAudioContext, out: AudioNode, t: number, song: Song, bar: number): number {
  const beat = 60 / song.bpm;
  const swing = beat * (2 / 3); // swung eighth: the "and" lands two-thirds through the beat
  const chord = song.chords[bar % song.chords.length]!;
  const next = song.chords[(bar + 1) % song.chords.length]!;
  const r = rng(bar * 7919 + song.bpm);

  // Drums: brushed swish on every beat, accented on 2 and 4; ride on the swing pattern; soft kick.
  for (let b = 0; b < 4; b++) {
    brush(ctx, out, t + b * beat, beat * 0.9, b % 2 ? 0.05 : 0.03);
    brush(ctx, out, t + b * beat, 0.06, 0.025, 7500);
    if (b % 2 === 1) brush(ctx, out, t + b * beat + swing, 0.05, 0.018, 7500);
  }
  if (r() < 0.8) kick(ctx, out, t, 0.12);

  // Walking bass: root, chord tone, chord tone, chromatic approach to the next root.
  const tones = [chord.root, chord.root + (r() < 0.5 ? 7 : 3), chord.root + (r() < 0.5 ? 10 : 5), next.root + (r() < 0.5 ? 1 : -1)];
  tones.forEach((n, i) => bass(ctx, out, t + i * beat, n, beat * 0.95, 0.24));

  // Rhodes comping: on 1, and a pushed chord on the "and" of 2 most bars.
  rhodes(ctx, out, t + 0.01, chord.voicing, beat * 2.2, 0.035);
  if (r() < 0.7) rhodes(ctx, out, t + beat + swing, chord.voicing.slice(1), beat * 1.5, 0.028);

  // Colour instrument.
  if (song.colour === 'erhu' && bar % 2 === 0) {
    const a = chord.scale[Math.floor(r() * chord.scale.length)]!;
    const b2 = chord.scale[Math.floor(r() * chord.scale.length)]!;
    erhu(ctx, out, t + beat * 0.5, a, a - 2, beat * 2.2, 0.035);
    erhu(ctx, out, t + beat * 2.75, b2, a, beat * 3.5, 0.03);
  } else if (song.colour === 'guzheng') {
    for (let i = 0; i < 4; i++) if (r() < 0.6) guzheng(ctx, out, t + i * beat + (i % 2 ? swing - beat / 2 : 0), chord.scale[Math.floor(r() * chord.scale.length)]!, 0.05);
  } else if (bar % 4 === 3) {
    // Sparse Rhodes melody in the first loop.
    rhodes(ctx, out, t + beat * 2, [chord.scale[Math.floor(r() * chord.scale.length)]!], beat * 1.5, 0.03);
  }
  return beat * 4;
}

/**
 * Live music player: schedules bars ~1 s ahead, rotates songs every 16 bars with a 4 s crossfade.
 * Each song plays into its own gain so the outgoing loop can fade while the next fades in.
 */
export class MusicPlayer {
  private timer = 0;
  private readonly voices: { song: number; bar: number; nextAt: number; gain: GainNode; endAt: number }[] = [];
  private songIndex = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly barsPerSong = 16,
    private readonly crossfade = 4,
  ) {}

  get playing(): boolean {
    return this.timer !== 0;
  }

  start(): void {
    if (this.timer) return;
    const at = this.ctx.currentTime + 0.1;
    this.voices.push(this.newVoice(this.songIndex, at, 1.5));
    this.timer = window.setInterval(() => this.tick(), 200);
    this.tick();
  }

  stop(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
    const now = this.ctx.currentTime;
    for (const v of this.voices) {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(v.gain.gain.value, now);
      v.gain.gain.linearRampToValueAtTime(0, now + 0.8);
      window.setTimeout(() => v.gain.disconnect(), 1200);
    }
    this.voices.length = 0;
  }

  private newVoice(song: number, at: number, fadeIn: number) {
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(1, at + fadeIn);
    gain.connect(this.out);
    return { song, bar: 0, nextAt: at, gain, endAt: Infinity };
  }

  private tick(): void {
    const horizon = this.ctx.currentTime + 1.2;
    for (const v of [...this.voices]) {
      while (v.nextAt < horizon && v.nextAt < v.endAt) {
        const len = scheduleBar(this.ctx, v.gain, v.nextAt, SONGS[v.song]!, v.bar);
        v.bar++;
        v.nextAt += len;
        // Time to hand over: start the next song fading in under this one.
        if (v.bar === this.barsPerSong && v.endAt === Infinity) {
          this.songIndex = (v.song + 1) % SONGS.length;
          this.voices.push(this.newVoice(this.songIndex, v.nextAt - 0.05, this.crossfade));
          v.gain.gain.setValueAtTime(1, v.nextAt);
          v.gain.gain.linearRampToValueAtTime(0, v.nextAt + this.crossfade);
          v.endAt = v.nextAt + this.crossfade;
        }
      }
      if (this.ctx.currentTime > v.endAt + 1) {
        v.gain.disconnect();
        this.voices.splice(this.voices.indexOf(v), 1);
      }
    }
  }
}

/** Renders `seconds` of a song offline (for auditions); returns the bars scheduled. */
export function scheduleSong(ctx: BaseAudioContext, out: AudioNode, song: number, from: number, seconds: number): number {
  let t = from;
  let bar = 0;
  while (t < from + seconds) {
    t += scheduleBar(ctx, out, t, SONGS[song]!, bar);
    bar++;
  }
  return bar;
}
