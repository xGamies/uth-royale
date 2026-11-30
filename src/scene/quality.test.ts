import { describe, expect, it } from 'vitest';
import { QUALITY_LEVELS, QUALITY_PRESETS, defaultQualityFor, isQualityLevel, pixelRatioFor } from './quality';

describe('quality presets', () => {
  it('has Low / Medium / High / Ultra in ascending cost', () => {
    expect(QUALITY_LEVELS).toEqual(['low', 'medium', 'high', 'ultra']);
    for (let i = 1; i < QUALITY_LEVELS.length; i++) {
      const lo = QUALITY_PRESETS[QUALITY_LEVELS[i - 1]!];
      const hi = QUALITY_PRESETS[QUALITY_LEVELS[i]!];
      expect(hi.shadowMapSize).toBeGreaterThanOrEqual(lo.shadowMapSize);
      expect(hi.maxPixelRatio * hi.renderScale).toBeGreaterThanOrEqual(lo.maxPixelRatio * lo.renderScale);
      expect(hi.roundSegments).toBeGreaterThanOrEqual(lo.roundSegments);
      expect(hi.feltTextureWidth).toBeGreaterThanOrEqual(lo.feltTextureWidth);
    }
  });

  it('turns cinematic effects off on Low only', () => {
    expect(QUALITY_PRESETS.low.depthOfField).toBe(false);
    expect(QUALITY_PRESETS.low.bloom).toBe(false);
    for (const level of ['medium', 'high', 'ultra'] as const) {
      expect(QUALITY_PRESETS[level].depthOfField).toBe(true);
      expect(QUALITY_PRESETS[level].bloom).toBe(true);
    }
  });

  it('picks a sensible default per device', () => {
    expect(defaultQualityFor({ coarsePointer: false })).toBe('high');
    expect(defaultQualityFor({ coarsePointer: true })).toBe('medium');
    expect(defaultQualityFor({ coarsePointer: false, deviceMemoryGb: 2 })).toBe('low');
    expect(defaultQualityFor({ coarsePointer: false, hardwareConcurrency: 2 })).toBe('low');
    expect(defaultQualityFor({ coarsePointer: false, deviceMemoryGb: 8, hardwareConcurrency: 8 })).toBe('high');
  });

  it('caps the pixel ratio per preset', () => {
    expect(pixelRatioFor(QUALITY_PRESETS.high, 3)).toBe(1.5);
    expect(pixelRatioFor(QUALITY_PRESETS.high, 1)).toBe(1);
    expect(pixelRatioFor(QUALITY_PRESETS.low, 2)).toBeCloseTo(0.8);
    expect(pixelRatioFor(QUALITY_PRESETS.ultra, 2)).toBe(2);
  });

  it('validates level ids', () => {
    expect(isQualityLevel('ultra')).toBe(true);
    expect(isQualityLevel('epic')).toBe(false);
    expect(isQualityLevel(3)).toBe(false);
  });
});
