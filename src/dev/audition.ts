// Dev-only: `await __audition()` renders every sound offline into captures/audition.wav and reports
// each cue's peak and loudness, so levels can be checked objectively and the mix can be heard
// without playing the game. Order: every event (synth; then the CC0 sample where one exists),
// 10 s of each music loop, then 10 s of room ambience.
import { scheduleDistantChips, startRoomTone } from '../audio/ambience';
import { SONGS, scheduleSong } from '../audio/music';
import { SAMPLES, SOUND_EVENTS, dbToGain, type SoundEvent } from '../audio/soundbank';
import { VOICES } from '../audio/synth';

const RATE = 44100;

function wav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels;
  const n = buf.length;
  const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  data.setUint32(4, 36 + n * ch * 2, true);
  str(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, ch, true);
  data.setUint32(24, buf.sampleRate, true);
  data.setUint32(28, buf.sampleRate * ch * 2, true);
  data.setUint16(32, ch * 2, true);
  data.setUint16(34, 16, true);
  str(36, 'data');
  data.setUint32(40, n * ch * 2, true);
  const chans = [...Array(ch).keys()].map((c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (const c of chans) {
    data.setInt16(o, Math.max(-1, Math.min(1, c[i]!)) * 0x7fff, true);
    o += 2;
  }
  return new Blob([data.buffer], { type: 'audio/wav' });
}

const db = (v: number) => (v > 0 ? 20 * Math.log10(v) : -Infinity);

export function installAudition(): void {
  const audition = async (name = 'audition') => {
    const events = Object.keys(SOUND_EVENTS) as SoundEvent[];
    // Decode the CC0 samples once with a throwaway context.
    const decoder = new OfflineAudioContext(2, RATE, RATE);
    const samples = new Map<SoundEvent, AudioBuffer>();
    for (const e of events) {
      const file = SAMPLES[e]?.files[0];
      if (!file) continue;
      const res = await fetch(`${import.meta.env.BASE_URL}audio/${file}`);
      samples.set(e, await decoder.decodeAudioData(await res.arrayBuffer()));
    }
    const slot = (e: SoundEvent) => (e.startsWith('stinger.') ? 4.5 : e === 'shuffler.run' || e.startsWith('tension') ? 2.2 : 1.1);
    const cues: { label: string; at: number; len: number }[] = [];
    let t = 0.3;
    for (const e of events) {
      cues.push({ label: `${e} (synth)`, at: t, len: slot(e) });
      t += slot(e);
      if (samples.has(e)) {
        cues.push({ label: `${e} (sample)`, at: t, len: slot(e) });
        t += slot(e);
      }
    }
    const musicAt = t + 0.5;
    const ambienceAt = musicAt + SONGS.length * 10 + 0.5;
    const total = ambienceAt + 10.5;

    const ctx = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.ratio.value = 8;
    limiter.connect(ctx.destination);
    for (const c of cues) {
      const e = c.label.split(' ')[0] as SoundEvent;
      const g = ctx.createGain();
      g.gain.value = dbToGain(SOUND_EVENTS[e].gainDb);
      g.connect(limiter);
      if (c.label.endsWith('(sample)')) {
        const src = ctx.createBufferSource();
        src.buffer = samples.get(e)!;
        const sg = ctx.createGain();
        sg.gain.value = dbToGain(SAMPLES[e]?.gainDb ?? 0);
        src.connect(sg).connect(g);
        src.start(c.at);
      } else {
        VOICES[e](ctx, g, c.at, { pitch: 1, variant: 0 });
      }
    }
    // Music at the default mix level (35% slider → ~0.12 gain), each loop for 10 s.
    SONGS.forEach((_, i) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, musicAt + i * 10);
      g.gain.linearRampToValueAtTime(0.12, musicAt + i * 10 + 0.5);
      g.gain.setValueAtTime(0.12, musicAt + i * 10 + 9.3);
      g.gain.linearRampToValueAtTime(0, musicAt + i * 10 + 10);
      g.connect(limiter);
      scheduleSong(ctx, g, i, musicAt + i * 10, 10);
    });
    const amb = ctx.createGain();
    amb.gain.value = 0.12; // default ambience slider (35% → 0.12)
    amb.connect(limiter);
    startRoomTone(ctx, amb, ambienceAt).stop(ambienceAt + 10);
    scheduleDistantChips(ctx, amb, ambienceAt, ambienceAt + 9.5, 7);

    const out = await ctx.startRendering();
    const L = out.getChannelData(0);
    const R = out.getChannelData(1);
    const measure = (from: number, len: number) => {
      let peak = 0;
      let sum = 0;
      const a = Math.floor(from * RATE);
      const b = Math.min(L.length, Math.floor((from + len) * RATE));
      for (let i = a; i < b; i++) {
        const v = Math.max(Math.abs(L[i]!), Math.abs(R[i]!));
        peak = Math.max(peak, v);
        sum += (L[i]! ** 2 + R[i]! ** 2) / 2;
      }
      return { peakDb: Number(db(peak).toFixed(1)), rmsDb: Number(db(Math.sqrt(sum / Math.max(1, b - a))).toFixed(1)) };
    };
    const report: Record<string, { at: number; peakDb: number; rmsDb: number }> = {};
    for (const c of cues) report[c.label] = { at: Number(c.at.toFixed(2)), ...measure(c.at, c.len) };
    SONGS.forEach((s, i) => (report[`music: ${s.name}`] = { at: musicAt + i * 10, ...measure(musicAt + i * 10, 10) }));
    report['ambience'] = { at: ambienceAt, ...measure(ambienceAt, 10) };

    const res = await fetch(`/__capture?name=${encodeURIComponent(name)}&ext=wav`, { method: 'POST', body: wav(out) });
    if (!res.ok) throw new Error(`save failed: ${res.status}`);
    return { seconds: Number(total.toFixed(1)), clipped: measure(0, total).peakDb >= -0.1, report };
  };
  (window as unknown as { __audition: typeof audition }).__audition = audition;
}
