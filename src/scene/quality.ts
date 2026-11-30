// Render quality presets (Low / Medium / High / Ultra). No Three imports so it stays testable.

export const QUALITY_LEVELS = ['low', 'medium', 'high', 'ultra'] as const;
export type QualityLevel = (typeof QUALITY_LEVELS)[number];

export interface QualityPreset {
  /** Upper bound for devicePixelRatio. */
  readonly maxPixelRatio: number;
  /** Multiplier on the capped pixel ratio (Low renders under native). */
  readonly renderScale: number;
  readonly shadowMapSize: number;
  /** 'pcf' = PCF with radius blur, 'vsm' = variance shadow maps. */
  readonly shadowType: 'pcf' | 'vsm';
  readonly shadowRadius: number;
  readonly depthOfField: boolean;
  /** Resolution scale of the depth-of-field buffers (1 = full resolution). */
  readonly dofResolution: number;
  readonly bloom: boolean;
  readonly smaa: 'low' | 'medium' | 'high' | 'ultra';
  /** MSAA samples on the composer's render target; SMAA still runs on top. */
  readonly msaaSamples: number;
  readonly filmGrain: boolean;
  readonly haze: boolean;
  /** Radial segments for chips and other round meshes. */
  readonly roundSegments: number;
  /** Pixel width for the canvas-rendered felt (clamped to the GPU's max texture size). */
  readonly feltTextureWidth: number;
}

export const QUALITY_PRESETS: Readonly<Record<QualityLevel, QualityPreset>> = {
  low: {
    maxPixelRatio: 1,
    renderScale: 0.8,
    shadowMapSize: 1024,
    shadowType: 'pcf',
    shadowRadius: 2,
    depthOfField: false,
    dofResolution: 0.5,
    bloom: false,
    smaa: 'low',
    msaaSamples: 0,
    filmGrain: false,
    haze: false,
    roundSegments: 24,
    feltTextureWidth: 2048,
  },
  medium: {
    maxPixelRatio: 1.25,
    renderScale: 1,
    shadowMapSize: 1024,
    shadowType: 'pcf',
    shadowRadius: 3,
    depthOfField: true,
    dofResolution: 0.5,
    bloom: true,
    smaa: 'medium',
    msaaSamples: 0,
    filmGrain: false,
    haze: true,
    roundSegments: 32,
    feltTextureWidth: 2048,
  },
  high: {
    maxPixelRatio: 1.5,
    renderScale: 1,
    shadowMapSize: 2048,
    shadowType: 'pcf',
    shadowRadius: 4,
    depthOfField: true,
    dofResolution: 1,
    bloom: true,
    smaa: 'high',
    msaaSamples: 4,
    filmGrain: true,
    haze: true,
    roundSegments: 48,
    feltTextureWidth: 4096,
  },
  ultra: {
    maxPixelRatio: 2,
    renderScale: 1,
    shadowMapSize: 4096,
    shadowType: 'vsm',
    shadowRadius: 6,
    depthOfField: true,
    dofResolution: 1,
    bloom: true,
    smaa: 'ultra',
    msaaSamples: 8,
    filmGrain: true,
    haze: true,
    roundSegments: 64,
    feltTextureWidth: 8192,
  },
};

export const QUALITY_LABEL_KEYS: Readonly<Record<QualityLevel, string>> = {
  low: 'quality.low',
  medium: 'quality.medium',
  high: 'quality.high',
  ultra: 'quality.ultra',
};

export function isQualityLevel(value: unknown): value is QualityLevel {
  return typeof value === 'string' && (QUALITY_LEVELS as readonly string[]).includes(value);
}

export interface DeviceHints {
  /** True for touch-first devices (phones, tablets). */
  readonly coarsePointer: boolean;
  readonly deviceMemoryGb?: number | undefined;
  readonly hardwareConcurrency?: number | undefined;
}

/** First-run default: High on desktops, Medium on touch devices, Low on weak hardware. */
export function defaultQualityFor(hints: DeviceHints): QualityLevel {
  const weak = (hints.deviceMemoryGb !== undefined && hints.deviceMemoryGb <= 2) ||
    (hints.hardwareConcurrency !== undefined && hints.hardwareConcurrency <= 2);
  if (weak) return 'low';
  return hints.coarsePointer ? 'medium' : 'high';
}

/** Effective pixel ratio for a preset on a given display (Ultra: min(devicePixelRatio, 2)). */
export function pixelRatioFor(preset: QualityPreset, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio, preset.maxPixelRatio) * preset.renderScale;
}
