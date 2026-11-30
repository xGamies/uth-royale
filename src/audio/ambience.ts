// Room tone: distant murmur, air-con hum, and the odd chip from another table.
// Very low, procedural, endless.
import { distantChip, noiseBuffer } from './synth';

/** Brown noise (integrated white), normalised, for a soft low rumble. */
function brownBuffer(ctx: BaseAudioContext, seconds = 4): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  const white = noiseBuffer(ctx).getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    last = (last + 0.02 * white[i % white.length]!) / 1.02;
    d[i] = last * 3.5;
  }
  return buf;
}

/** Starts the looping beds into `out`; returns a function that schedules distant chips until `until`. */
export function startRoomTone(ctx: BaseAudioContext, out: AudioNode, at: number): { stop: (when: number) => void } {
  const sources: AudioScheduledSourceNode[] = [];

  // Air-con: brown noise under a low-pass, plus a whisper of mains hum.
  const hum = ctx.createBufferSource();
  hum.buffer = brownBuffer(ctx);
  hum.loop = true;
  const humLp = ctx.createBiquadFilter();
  humLp.type = 'lowpass';
  humLp.frequency.value = 220;
  const humGain = ctx.createGain();
  humGain.gain.value = 0.22;
  hum.connect(humLp).connect(humGain).connect(out);
  hum.start(at);
  sources.push(hum);

  const mains = ctx.createOscillator();
  mains.frequency.value = 100;
  const mainsGain = ctx.createGain();
  mainsGain.gain.value = 0.004;
  mains.connect(mainsGain).connect(out);
  mains.start(at);
  sources.push(mains);

  // Murmur: two band-passed noise beds whose levels drift slowly and independently.
  for (const [freq, lfoHz, level] of [[380, 0.11, 0.05], [850, 0.23, 0.03]] as const) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = level;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = lfoHz;
    const depth = ctx.createGain();
    depth.gain.value = level * 0.5;
    lfo.connect(depth).connect(g.gain);
    src.connect(bp).connect(g).connect(out);
    src.start(at, freq / 1000);
    lfo.start(at);
    sources.push(src, lfo);
  }

  return {
    stop: (when) => {
      for (const s of sources) s.stop(when);
    },
  };
}

/** Schedules distant chip clatter between `from` and `to` (seconds), panned around the room. */
export function scheduleDistantChips(ctx: BaseAudioContext, out: AudioNode, from: number, to: number, seed = 1): number {
  let t = from;
  let n = 0;
  let s = seed >>> 0 || 1;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  while (t < to) {
    t += 0.8 + rand() * 3.5;
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand() * 1.6 - 0.8;
    pan.connect(out);
    distantChip(ctx, pan, t, n++);
  }
  return n;
}
