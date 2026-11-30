import { describe, expect, it } from 'vitest';
import { sliderToGain } from './mixer';
import { DUCKING, DUCK_DB, SAMPLES, SOUND_EVENTS, dbToGain, nextVariant, panFor, pitchFor, type SoundEvent } from './soundbank';
import { VOICES } from './synth';

describe('sound bank', () => {
  it('every event has a procedural voice (the game must sound right with zero files)', () => {
    for (const e of Object.keys(SOUND_EVENTS) as SoundEvent[]) expect(typeof VOICES[e]).toBe('function');
  });

  it('sample lists point at the Kenney pack and have at most as many files as variants', () => {
    for (const [event, s] of Object.entries(SAMPLES)) {
      expect(s!.files.length).toBeGreaterThan(0);
      expect(s!.files.length).toBeLessThanOrEqual(SOUND_EVENTS[event as SoundEvent].variants);
      for (const f of s!.files) expect(f).toMatch(/^kenney\/[a-z0-9-]+\.ogg$/);
    }
  });

  it('only sound effects use samples; music, ambience and UI stay procedural', () => {
    for (const event of Object.keys(SAMPLES) as SoundEvent[]) expect(SOUND_EVENTS[event].bus).toBe('sfx');
  });

  it('ducks the music by 4 dB on the dealer reveal and on wins', () => {
    expect(DUCK_DB).toBe(-4);
    expect(dbToGain(DUCK_DB)).toBeCloseTo(0.631, 3);
    expect(DUCKING['tension.heartbeat']).toBeGreaterThan(0);
    for (const e of ['stinger.winSmall', 'stinger.winMedium', 'stinger.winBig', 'stinger.royal'] as const) expect(DUCKING[e]).toBeGreaterThan(0);
  });
});

describe('helpers', () => {
  it('pans by table x, subtly and clamped', () => {
    expect(panFor(undefined)).toBe(0);
    expect(panFor(0)).toBe(0);
    expect(panFor(-0.47)).toBeLessThan(0); // shuffler, dealer's right = screen left
    expect(panFor(10)).toBe(0.75);
    expect(panFor(-10)).toBe(-0.75);
    expect(panFor(Number.NaN)).toBe(0);
  });

  it('randomises pitch within ± jitter', () => {
    expect(pitchFor(1, 0.08, () => 0)).toBeCloseTo(0.92);
    expect(pitchFor(1, 0.08, () => 0.999999)).toBeCloseTo(1.08, 4);
    expect(pitchFor(1.1, 0, Math.random)).toBe(1.1);
  });

  it('never repeats the same variant twice in a row', () => {
    let last = -1;
    for (let i = 0; i < 500; i++) {
      const v = nextVariant(6, last);
      expect(v).not.toBe(last);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(6);
      last = v;
    }
    expect(nextVariant(1, 0)).toBe(0);
    expect(nextVariant(2, 0, () => 0.9)).toBe(1);
    expect(nextVariant(2, 1, () => 0.1)).toBe(0);
  });

  it('slider-to-gain is perceptual and clamped', () => {
    expect(sliderToGain(0)).toBe(0);
    expect(sliderToGain(1)).toBe(1);
    expect(sliderToGain(0.5)).toBe(0.25);
    expect(sliderToGain(2)).toBe(1);
    expect(sliderToGain(-1)).toBe(0);
  });
});
