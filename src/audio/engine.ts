// Audio engine: one AudioContext shared with Howler. Samples play through Howler
// (variants, rate = pitch, stereo pan) and Howler's master output is re-routed into our SFX bus, so
// samples and procedural voices share the same mixer, limiter, mute and levels.
import { Howl, Howler } from 'howler';
import { startRoomTone, scheduleDistantChips } from './ambience';
import { Mixer, type MixLevels } from './mixer';
import { MusicPlayer } from './music';
import {
  DUCKING,
  SAMPLES,
  SOUND_EVENTS,
  dbToGain,
  nextVariant,
  onSound,
  panFor,
  pitchFor,
  type SoundCue,
  type SoundEvent,
} from './soundbank';
import { VOICES } from './synth';

export interface AudioPrefs extends MixLevels {
  readonly musicOn: boolean;
}

export class AudioEngine {
  readonly ctx: AudioContext;
  readonly mixer: Mixer;
  private readonly howls = new Map<string, Howl>();
  private readonly lastVariant = new Map<SoundEvent, number>();
  private readonly music: MusicPlayer;
  private unlocked = false;
  private musicOn: boolean;
  private chipTimer = 0;
  /** How many cues each path served (for checks): samples vs procedural. */
  readonly stats = { sample: 0, synth: 0 };

  constructor(prefs: AudioPrefs) {
    // Howler suspends its AudioContext after 30 s without a sample. We share that context with the
    // procedural music and room tone, which Howler can't see, so it must never do that.
    Howler.autoSuspend = false;
    // Create the Howls first: that sets up Howler's AudioContext, which we then share.
    const base = import.meta.env.BASE_URL;
    for (const spec of Object.values(SAMPLES)) {
      for (const file of spec?.files ?? []) {
        if (!this.howls.has(file)) this.howls.set(file, new Howl({ src: [`${base}audio/${file}`], preload: true }));
      }
    }
    const ctx = Howler.ctx ?? new AudioContext();
    this.ctx = ctx;
    this.mixer = new Mixer(ctx, ctx.destination, prefs);
    if (Howler.usingWebAudio && Howler.masterGain) {
      Howler.masterGain.disconnect();
      Howler.masterGain.connect(this.mixer.buses.sfx);
    }
    this.music = new MusicPlayer(ctx, this.mixer.buses.music);
    this.musicOn = prefs.musicOn;
    onSound((cue) => this.play(cue));
  }

  get isUnlocked(): boolean {
    return this.unlocked && this.ctx.state === 'running';
  }

  /** Call from a user gesture (the "Tap to take your seat" splash). Starts the room and the music. */
  async unlock(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (this.unlocked) return;
    this.unlocked = true;
    // The browser can still stop the sound (a phone call, sleep): the next tap or key brings it back.
    document.addEventListener('pointerdown', this.resume, true);
    document.addEventListener('keydown', this.resume, true);
    const at = this.ctx.currentTime + 0.05;
    startRoomTone(this.ctx, this.mixer.buses.ambience, at);
    const chips = () => {
      const now = this.ctx.currentTime;
      scheduleDistantChips(this.ctx, this.mixer.buses.ambience, now, now + 10, Math.floor(now * 1000));
    };
    chips();
    this.chipTimer = window.setInterval(chips, 10_000);
    if (this.musicOn) this.music.start();
  }

  private readonly resume = (): void => {
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined); // retried on the next gesture
  };

  setLevels(levels: Partial<MixLevels>): void {
    this.mixer.set(levels);
  }

  setMusicOn(on: boolean): void {
    this.musicOn = on;
    if (!this.unlocked) return;
    if (on) this.music.start();
    else this.music.stop();
  }

  toggleMute(): boolean {
    const muted = !this.mixer.current.muted;
    this.mixer.set({ muted });
    return muted;
  }

  /** Plays a semantic cue: a CC0 sample when one is loaded, otherwise (or layered) the synth voice. */
  play(cue: SoundCue): void {
    if (!this.unlocked || this.ctx.state !== 'running') return;
    const spec = SOUND_EVENTS[cue.event];
    const variant = nextVariant(spec.variants, this.lastVariant.get(cue.event) ?? -1);
    this.lastVariant.set(cue.event, variant);
    const pitch = pitchFor(cue.pitch ?? 1, spec.pitchJitter);
    const pan = spec.spatial ? panFor(cue.x) : 0;
    const gain = dbToGain(spec.gainDb);

    const sample = SAMPLES[cue.event];
    const file = sample?.files[variant % sample.files.length];
    const howl = file ? this.howls.get(file) : undefined;
    let usedSample = false;
    if (howl && howl.state() === 'loaded') {
      const id = howl.play();
      howl.rate(pitch, id);
      howl.stereo(pan, id);
      howl.volume(gain * dbToGain(sample?.gainDb ?? 0), id);
      usedSample = true;
      this.stats.sample++;
    }
    if (!usedSample || sample?.layer) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      const level = this.ctx.createGain();
      level.gain.value = gain * (usedSample ? 0.6 : 1);
      panner.connect(level).connect(this.mixer.buses[spec.bus]);
      VOICES[cue.event](this.ctx, panner, this.ctx.currentTime + 0.005, { pitch, variant });
      window.setTimeout(() => level.disconnect(), 6000);
      if (!usedSample) this.stats.synth++;
    }

    const duck = DUCKING[cue.event];
    if (duck) this.mixer.duck(duck);
  }

  dispose(): void {
    document.removeEventListener('pointerdown', this.resume, true);
    document.removeEventListener('keydown', this.resume, true);
    window.clearInterval(this.chipTimer);
    this.music.stop();
    void this.ctx.close();
  }
}
