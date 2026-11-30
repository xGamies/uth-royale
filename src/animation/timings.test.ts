import { describe, expect, it } from 'vitest';
import { SOUND_EVENTS } from '../audio/soundbank';
import { TIMINGS, TURBO_DEAL_CAP, cinematicsEnabled, fitTimeScale, isSpeed, timeScaleFor } from './timings';

describe('timings', () => {
  it('keeps the key beats', () => {
    expect(TIMINGS.turnRiverPause).toBe(0.2);
    expect(TIMINGS.revealHold).toBe(0.6);
    expect(TIMINGS.slideStagger).toBeCloseTo(0.12);
  });

  it('Turbo fits any deal timeline inside the 0.5 s cap', () => {
    expect(TURBO_DEAL_CAP).toBeLessThanOrEqual(0.5);
    for (const duration of [0.2, 1, 3.7, 12]) {
      const scale = fitTimeScale(duration, TURBO_DEAL_CAP, timeScaleFor({ speed: 'turbo', reducedMotion: false }));
      expect(duration / scale).toBeLessThanOrEqual(TURBO_DEAL_CAP + 1e-9);
    }
  });

  it('never slows a timeline down to fit', () => {
    expect(fitTimeScale(0.1, 0.45, 4)).toBe(4);
  });

  it('Fast and Turbo speed up; reduced motion shortens further and drops cinematics', () => {
    const normal = timeScaleFor({ speed: 'normal', reducedMotion: false });
    expect(timeScaleFor({ speed: 'fast', reducedMotion: false })).toBeGreaterThan(normal);
    expect(timeScaleFor({ speed: 'turbo', reducedMotion: false })).toBeGreaterThan(timeScaleFor({ speed: 'fast', reducedMotion: false }));
    expect(timeScaleFor({ speed: 'normal', reducedMotion: true })).toBeGreaterThan(normal);
    expect(cinematicsEnabled({ speed: 'normal', reducedMotion: false })).toBe(true);
    expect(cinematicsEnabled({ speed: 'turbo', reducedMotion: false })).toBe(false);
    expect(cinematicsEnabled({ speed: 'normal', reducedMotion: true })).toBe(false);
  });

  it('validates speed ids', () => {
    expect(isSpeed('turbo')).toBe(true);
    expect(isSpeed('warp')).toBe(false);
  });
});

describe('sound bank', () => {
  it('lists the shuffler and dealing sounds', () => {
    for (const id of ['shuffler.run', 'shuffler.dispense', 'card.slide'] as const) expect(SOUND_EVENTS[id]).toBeDefined();
  });

  it('every event has a description, at least one variant and a sane pitch spread', () => {
    for (const spec of Object.values(SOUND_EVENTS)) {
      expect(spec.description.length).toBeGreaterThan(5);
      expect(spec.variants).toBeGreaterThanOrEqual(1);
      expect(spec.pitchJitter).toBeGreaterThanOrEqual(0);
      expect(spec.pitchJitter).toBeLessThanOrEqual(0.1);
    }
  });
});
