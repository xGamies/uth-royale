import { describe, expect, it } from 'vitest';
import { HAND_NAME_KEYS } from '../engine/evaluator';
import { TRIPS_PAYTABLE_PRESET_LABEL_KEYS } from '../engine/paytables';
import en from './en.json';
import zhHant from './zh-Hant.json';

describe('i18n dictionaries', () => {
  it('English and 繁體中文 have exactly the same keys', () => {
    expect(Object.keys(zhHant).sort()).toEqual(Object.keys(en).sort());
  });

  it('every engine label key exists with a non-empty value in both languages', () => {
    const keys = [...Object.values(HAND_NAME_KEYS), ...Object.values(TRIPS_PAYTABLE_PRESET_LABEL_KEYS), 'settings.tripsPaytable'];
    for (const dict of [en, zhHant] as Record<string, string>[]) {
      for (const key of keys) expect(dict[key], key).toBeTruthy();
    }
  });
});
