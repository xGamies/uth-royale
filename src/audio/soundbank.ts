// Semantic sound bank: every event maps to a bus, a level, pitch randomisation,
// optional CC0 sample variants, and a procedural Web Audio fallback (audio/synth.ts). Animations
// emit events with `emitSound`; the audio engine subscribes with `onSound`.

export type Bus = 'sfx' | 'ui' | 'ambience' | 'music';

export interface SoundEventSpec {
  readonly bus: Bus;
  /** What the sound is, for the sound designer. */
  readonly description: string;
  /** Number of variants to rotate through (samples or synth variations). */
  readonly variants: number;
  /** Random pitch spread, ± fraction (0.08 = ±8%). */
  readonly pitchJitter: number;
  /** Pan by table position (spatial audio). */
  readonly spatial: boolean;
  /** Level trim in dB relative to the bus. */
  readonly gainDb: number;
}

export const SOUND_EVENTS = {
  // Automatic shuffler
  'shuffler.run': { bus: 'sfx', description: 'Shuffler running: motor whirr with riffle clatter, ~1 s', variants: 2, pitchJitter: 0.03, spatial: true, gainDb: -4 },
  'shuffler.dispense': { bus: 'sfx', description: 'Shuffler output "clack" as one card is pushed into the tray', variants: 4, pitchJitter: 0.06, spatial: true, gainDb: -8 },
  // Cards
  'card.slide': { bus: 'sfx', description: 'Card sliding across felt (dealer slide), length follows distance', variants: 8, pitchJitter: 0.06, spatial: true, gainDb: -5 },
  'card.tap': { bus: 'sfx', description: 'Soft tap as a card settles on the felt', variants: 4, pitchJitter: 0.05, spatial: true, gainDb: -9 },
  'card.flip': { bus: 'sfx', description: 'Card flip, rising pitch on the flop', variants: 4, pitchJitter: 0.05, spatial: true, gainDb: -3 },
  'card.peek': { bus: 'sfx', description: 'Paper flick as the hole-card corner lifts', variants: 2, pitchJitter: 0.05, spatial: true, gainDb: -6 },
  'card.fold': { bus: 'sfx', description: 'Cards tossed in on a fold', variants: 4, pitchJitter: 0.04, spatial: true, gainDb: -3 },
  // Chips
  'chip.clack': { bus: 'sfx', description: 'Chip on chip clack', variants: 7, pitchJitter: 0.08, spatial: true, gainDb: -3 },
  'chip.stack': { bus: 'sfx', description: 'Stack settling', variants: 6, pitchJitter: 0.05, spatial: true, gainDb: -4 },
  'chip.rake': { bus: 'sfx', description: 'Dealer raking chips across felt', variants: 6, pitchJitter: 0.04, spatial: true, gainDb: -4 },
  // Table and UI
  'table.knock': { bus: 'sfx', description: 'Check: two knuckle taps on the felt', variants: 2, pitchJitter: 0.04, spatial: false, gainDb: -7 },
  'ui.press': { bus: 'ui', description: 'Button press: soft press-down click', variants: 2, pitchJitter: 0.03, spatial: false, gainDb: -6 },
  'ui.hover': { bus: 'ui', description: 'Button hover: faint tick', variants: 1, pitchJitter: 0.02, spatial: false, gainDb: -16 },
  // Tension and stingers
  'tension.swell': { bus: 'sfx', description: 'Low swell under the turn/river pause', variants: 1, pitchJitter: 0, spatial: false, gainDb: -9 },
  'tension.heartbeat': { bus: 'sfx', description: 'Bass pulse during the 600 ms dealer-reveal hold', variants: 1, pitchJitter: 0, spatial: false, gainDb: -6 },
  'stinger.winSmall': { bus: 'sfx', description: 'Small win: short brass sparkle', variants: 1, pitchJitter: 0, spatial: false, gainDb: -6 },
  'stinger.winMedium': { bus: 'sfx', description: 'Medium win: brighter brass flourish', variants: 1, pitchJitter: 0, spatial: false, gainDb: -5 },
  'stinger.winBig': { bus: 'sfx', description: 'Straight or better: brass fanfare + crowd murmur', variants: 1, pitchJitter: 0, spatial: false, gainDb: -4 },
  'stinger.royal': { bus: 'sfx', description: 'Royal flush celebration cue', variants: 1, pitchJitter: 0, spatial: false, gainDb: -3 },
  'stinger.noQualify': { bus: 'sfx', description: 'Dealer does not qualify: soft chime', variants: 1, pitchJitter: 0, spatial: false, gainDb: -3 },
  'stinger.push': { bus: 'sfx', description: 'Push (tie): neutral two-note chime', variants: 1, pitchJitter: 0, spatial: false, gainDb: -4 },
  'stinger.lose': { bus: 'sfx', description: 'Soft felt sweep, no punishment vibe', variants: 1, pitchJitter: 0, spatial: false, gainDb: -2 },
} as const satisfies Record<string, SoundEventSpec>;

export type SoundEvent = keyof typeof SOUND_EVENTS;

/**
 * CC0 recordings that beat the synth for this event (Kenney "Casino Audio", see ASSETS.md).
 * `layer` also plays the synth underneath (e.g. the shuffler's motor under the riffle).
 * Events not listed here are fully procedural.
 */
export const SAMPLES: Partial<Record<SoundEvent, { readonly files: readonly string[]; readonly layer?: boolean; readonly gainDb?: number }>> = {
  'card.slide': { files: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `kenney/card-slide-${i}.ogg`), gainDb: -4 },
  'card.tap': { files: [1, 2, 3, 4].map((i) => `kenney/card-place-${i}.ogg`), gainDb: -4 },
  'card.fold': { files: [1, 2, 3, 4].map((i) => `kenney/card-shove-${i}.ogg`), gainDb: -4 },
  'card.peek': { files: [1, 2].map((i) => `kenney/card-fan-${i}.ogg`), gainDb: -6 },
  'shuffler.run': { files: ['kenney/card-shuffle.ogg'], layer: true, gainDb: -3 },
  'chip.clack': { files: [...[1, 2, 3].map((i) => `kenney/chip-lay-${i}.ogg`), ...[1, 2, 3, 4].map((i) => `kenney/chips-collide-${i}.ogg`)], gainDb: -4 },
  'chip.stack': { files: [1, 2, 3, 4, 5, 6].map((i) => `kenney/chips-stack-${i}.ogg`), gainDb: -4 },
  'chip.rake': { files: [1, 2, 3, 4, 5, 6].map((i) => `kenney/chips-handle-${i}.ogg`), gainDb: -4 },
};

/** Events that duck the music by 4 dB while they play. */
export const DUCKING: Partial<Record<SoundEvent, number>> = {
  'tension.heartbeat': 1.8,
  'stinger.winSmall': 1.5,
  'stinger.winMedium': 2,
  'stinger.winBig': 3,
  'stinger.royal': 5,
};
export const DUCK_DB = -4;

export interface SoundCue {
  readonly event: SoundEvent;
  /** Optional world x (metres) for panning. */
  readonly x?: number;
  /** Optional pitch multiplier on top of jitter (e.g. rising flop flips). */
  readonly pitch?: number;
}

// ---------- Pure helpers (unit-tested) ----------

export const dbToGain = (db: number): number => 10 ** (db / 20);

/** Stereo pan from table x (metres): the table is ~2.5 m wide; keep it subtle (±0.75). */
export function panFor(x: number | undefined): number {
  if (x === undefined || !Number.isFinite(x)) return 0;
  return Math.max(-0.75, Math.min(0.75, x / 0.7));
}

/** Pitch multiplier with ± jitter. `rand` returns [0, 1). */
export function pitchFor(base: number, jitter: number, rand: () => number = Math.random): number {
  return base * (1 + (rand() * 2 - 1) * jitter);
}

/** Next variant, never the same one twice in a row (when there is a choice). */
export function nextVariant(count: number, last: number, rand: () => number = Math.random): number {
  if (count <= 1) return 0;
  const pick = Math.floor(rand() * (count - 1));
  return pick >= last ? pick + 1 : pick;
}

// ---------- Event bus ----------

type Listener = (cue: SoundCue) => void;
const listeners = new Set<Listener>();

/** Called by animations at the exact beat a sound should play. */
export function emitSound(cue: SoundCue): void {
  for (const l of listeners) l(cue);
}

/** The audio engine subscribes here. Returns an unsubscribe function. */
export function onSound(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
