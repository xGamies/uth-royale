// Persisted player settings (localStorage). More keys arrive in later phases.
import {
  DEFAULT_TRIPS_PAYTABLE_PRESET,
  isTripsPaytablePreset,
  type TripsPaytablePreset,
} from '../engine/paytables';
import { isQualityLevel, type QualityLevel } from '../scene/quality';
import { isSpeed, type Speed } from '../animation/timings';
import { isMode, type Mode } from './stats';

export const SETTINGS_STORAGE_KEY = 'uth-royale.settings.v1';

export type { Locale } from "../i18n/i18n";
import type { Locale } from "../i18n/i18n";

export interface Settings {
  /** Which Trips pay table the table uses. */
  readonly tripsPaytable: TripsPaytablePreset;
  /** Render quality. null = not chosen yet, so pick from the device on start. */
  readonly quality: QualityLevel | null;
  /** UI language. null = not chosen yet, so follow the browser. */
  readonly locale: Locale | null;
  /** Colour-blind-safe four-colour deck. */
  readonly fourColourDeck: boolean;
  /** Animation speed: Normal / Fast / Turbo. */
  readonly speed: Speed;
  /** Reduced motion: follow the OS setting, or force on/off. */
  readonly motion: MotionPreference;
  /** Mixer levels 0..1 per bus, mute and music on/off. */
  readonly audio: AudioSettings;
  /** Play mode: Free / Coach / Drill / Challenge. */
  readonly mode: Mode;
  /** Advisor: raise pocket 22 pre-flop (full optimal) instead of checking (simplified). */
  readonly raiseDeuces: boolean;
}

export interface AudioSettings {
  readonly master: number;
  readonly music: number;
  readonly sfx: number;
  readonly ambience: number;
  readonly ui: number;
  readonly muted: boolean;
  readonly musicOn: boolean;
}

// Music and room tone sit well under the table sounds by default (low, never fatiguing).
export const DEFAULT_AUDIO: AudioSettings = { master: 0.8, music: 0.35, sfx: 0.85, ambience: 0.35, ui: 0.6, muted: false, musicOn: true };

const unit = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : d);

function parseAudio(v: unknown): AudioSettings {
  const a = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const d = DEFAULT_AUDIO;
  return {
    master: unit(a['master'], d.master),
    music: unit(a['music'], d.music),
    sfx: unit(a['sfx'], d.sfx),
    ambience: unit(a['ambience'], d.ambience),
    ui: unit(a['ui'], d.ui),
    muted: typeof a['muted'] === 'boolean' ? a['muted'] : d.muted,
    musicOn: typeof a['musicOn'] === 'boolean' ? a['musicOn'] : d.musicOn,
  };
}

export const MOTION_PREFERENCES = ['system', 'on', 'off'] as const;
export type MotionPreference = (typeof MOTION_PREFERENCES)[number];
const isMotion = (v: unknown): v is MotionPreference => typeof v === 'string' && (MOTION_PREFERENCES as readonly string[]).includes(v);

export const DEFAULT_SETTINGS: Settings = {
  tripsPaytable: DEFAULT_TRIPS_PAYTABLE_PRESET,
  quality: null,
  locale: null,
  fourColourDeck: false,
  speed: 'normal',
  motion: 'system',
  audio: DEFAULT_AUDIO,
  mode: 'coach',
  raiseDeuces: false,
};

/** The subset of the Web Storage API we use, so tests can pass a fake. */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

const isLocale = (v: unknown): v is Locale => v === 'en' || v === 'zh-Hant';

function defaultStore(): KeyValueStore | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // storage blocked (private mode, sandboxed iframe)
  }
}

/** Reads settings, falling back to defaults for anything missing or invalid. */
export function loadSettings(store: KeyValueStore | null = defaultStore()): Settings {
  let raw: unknown;
  try {
    const text = store?.getItem(SETTINGS_STORAGE_KEY);
    raw = text ? JSON.parse(text) : null;
  } catch {
    raw = null;
  }
  const saved = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const { tripsPaytable, quality, locale, fourColourDeck, speed, motion, audio, mode, raiseDeuces } = saved;
  return {
    tripsPaytable: isTripsPaytablePreset(tripsPaytable) ? tripsPaytable : DEFAULT_SETTINGS.tripsPaytable,
    quality: isQualityLevel(quality) ? quality : DEFAULT_SETTINGS.quality,
    locale: isLocale(locale) ? locale : DEFAULT_SETTINGS.locale,
    fourColourDeck: typeof fourColourDeck === 'boolean' ? fourColourDeck : DEFAULT_SETTINGS.fourColourDeck,
    speed: isSpeed(speed) ? speed : DEFAULT_SETTINGS.speed,
    motion: isMotion(motion) ? motion : DEFAULT_SETTINGS.motion,
    audio: parseAudio(audio),
    mode: isMode(mode) ? mode : DEFAULT_SETTINGS.mode,
    raiseDeuces: typeof raiseDeuces === 'boolean' ? raiseDeuces : DEFAULT_SETTINGS.raiseDeuces,
  };
}

/** Writes settings. Returns false if storage is unavailable or full. */
export function saveSettings(settings: Settings, store: KeyValueStore | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
