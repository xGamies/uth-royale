// Mixer: Master, Music, SFX, Ambience and UI buses with persisted levels, mute,
// and sidechain-style ducking of the music (−4 dB during the dealer reveal and on wins).
import type { Bus } from './soundbank';
import { DUCK_DB, dbToGain } from './soundbank';

export interface MixLevels {
  readonly master: number;
  readonly music: number;
  readonly sfx: number;
  readonly ambience: number;
  readonly ui: number;
  readonly muted: boolean;
}

/** Perceptual slider → gain (squared curve, so the middle of the slider sounds like the middle). */
export const sliderToGain = (v: number): number => Math.max(0, Math.min(1, v)) ** 2;

export class Mixer {
  readonly master: GainNode;
  readonly buses: Record<Bus, GainNode>;
  /** Separate gain after the music bus, so ducking never fights the user's slider. */
  private readonly duckNode: GainNode;
  private duckUntil = 0;
  private levels: MixLevels;

  constructor(
    private readonly ctx: AudioContext,
    destination: AudioNode,
    levels: MixLevels,
  ) {
    this.levels = levels;
    // A gentle limiter on the master: stingers stacked on music must never clip.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.connect(limiter).connect(destination);
    this.duckNode = ctx.createGain();
    this.duckNode.connect(this.master);
    const bus = () => ctx.createGain();
    this.buses = { music: bus(), sfx: bus(), ambience: bus(), ui: bus() };
    this.buses.music.connect(this.duckNode);
    for (const b of ['sfx', 'ambience', 'ui'] as const) this.buses[b].connect(this.master);
    this.apply(0);
  }

  get current(): MixLevels {
    return this.levels;
  }

  /** Linear gain a sample player should use for `bus` (master and mute included). */
  busGain(bus: Bus): number {
    return this.levels.muted ? 0 : sliderToGain(this.levels.master) * sliderToGain(this.levels[bus]);
  }

  set(levels: Partial<MixLevels>): void {
    this.levels = { ...this.levels, ...levels };
    this.apply(0.05);
  }

  private apply(ramp: number): void {
    const now = this.ctx.currentTime;
    const to = (p: AudioParam, v: number) => {
      p.cancelScheduledValues(now);
      p.setTargetAtTime(v, now, Math.max(0.001, ramp));
    };
    to(this.master.gain, this.levels.muted ? 0 : sliderToGain(this.levels.master));
    for (const b of ['music', 'sfx', 'ambience', 'ui'] as const) to(this.buses[b].gain, sliderToGain(this.levels[b]));
  }

  /** Dips the music by 4 dB for `seconds`, then eases back (overlapping ducks extend the hold). */
  duck(seconds: number): void {
    const now = this.ctx.currentTime;
    const p = this.duckNode.gain;
    const until = Math.max(this.duckUntil, now + seconds);
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(dbToGain(DUCK_DB), now + 0.15);
    p.setValueAtTime(dbToGain(DUCK_DB), until);
    p.linearRampToValueAtTime(1, until + 0.6);
    this.duckUntil = until;
  }
}
