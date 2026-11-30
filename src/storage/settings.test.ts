import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY, loadSettings, saveSettings, type KeyValueStore } from './settings';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('settings', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('defaults the Trips pay table to House', () => {
    expect(DEFAULT_SETTINGS.tripsPaytable).toBe('house');
    expect(loadSettings(memoryStore())).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips the Trips preset', () => {
    const store = memoryStore();
    expect(saveSettings({ ...DEFAULT_SETTINGS, tripsPaytable: 'standard' }, store)).toBe(true);
    expect(JSON.parse(store.data[SETTINGS_STORAGE_KEY]!)).toEqual({ ...DEFAULT_SETTINGS, tripsPaytable: 'standard' });
    expect(loadSettings(store).tripsPaytable).toBe('standard');
  });

  it('round-trips quality, locale and the four-colour deck', () => {
    const store = memoryStore();
    const custom = { tripsPaytable: 'house', quality: 'ultra', locale: 'zh-Hant', fourColourDeck: true, speed: 'turbo', motion: 'on', audio: { master: 0.5, music: 0, sfx: 1, ambience: 0.2, ui: 0.3, muted: true, musicOn: false }, mode: 'drill', raiseDeuces: true } as const;
    saveSettings(custom, store);
    expect(loadSettings(store)).toEqual(custom);
  });

  it('starts with no quality or locale chosen, so the device and browser decide', () => {
    expect(DEFAULT_SETTINGS.quality).toBeNull();
    expect(DEFAULT_SETTINGS.locale).toBeNull();
    expect(DEFAULT_SETTINGS.fourColourDeck).toBe(false);
    expect(DEFAULT_SETTINGS.speed).toBe('normal');
    expect(DEFAULT_SETTINGS.motion).toBe('system');
    expect(DEFAULT_SETTINGS.audio.musicOn).toBe(true);
    expect(DEFAULT_SETTINGS.audio.muted).toBe(false);
  });

  it('falls back to defaults for unknown, malformed or non-object data', () => {
    const junk = '{"tripsPaytable":"vegas","quality":"insane","locale":"fr","fourColourDeck":"yes","speed":"ludicrous","motion":"sometimes","audio":{"master":7,"music":"loud","muted":"yes"},"mode":"expert","raiseDeuces":1}';
    for (const raw of [junk, '{not json', '42', 'null', '""']) {
      expect(loadSettings(memoryStore({ [SETTINGS_STORAGE_KEY]: raw }))).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('copes with missing or failing storage', () => {
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(saveSettings(DEFAULT_SETTINGS, null)).toBe(false);
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(saveSettings(DEFAULT_SETTINGS, broken)).toBe(false);
  });

  it('uses globalThis.localStorage by default, or none when access throws', () => {
    const store = memoryStore();
    vi.stubGlobal('localStorage', store);
    expect(saveSettings({ ...DEFAULT_SETTINGS, tripsPaytable: 'standard' })).toBe(true);
    expect(loadSettings().tripsPaytable).toBe('standard');

    vi.stubGlobal('localStorage', undefined);
    expect(saveSettings(DEFAULT_SETTINGS)).toBe(false);

    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
});
