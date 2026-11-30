import en from './en.json';
import zhHant from './zh-Hant.json';

export type Locale = 'en' | 'zh-Hant';

const dictionaries: Record<Locale, Record<string, string>> = {
  en,
  'zh-Hant': zhHant,
};

/** zh-HK / zh-TW / zh-MO → 繁體中文, otherwise English. */
export function detectLocale(langs: readonly string[] = globalThis.navigator?.languages ?? []): Locale {
  const traditional = /^zh-(HK|TW|MO|Hant)/i;
  return langs.some((l) => traditional.test(l)) ? 'zh-Hant' : 'en';
}

let current: Locale = detectLocale();
const listeners = new Set<(locale: Locale) => void>();

export function getLocale(): Locale {
  return current;
}

export function setLocale(locale: Locale): void {
  if (locale === current) return;
  current = locale;
  for (const listener of listeners) listener(locale);
}

/** Subscribe to language switches. Returns an unsubscribe function. */
export function onLocaleChange(listener: (locale: Locale) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Look up a user-facing string. Falls back to English, then to the key. */
export function t(key: string): string {
  return dictionaries[current][key] ?? dictionaries.en[key] ?? key;
}

/** Look up a string in a specific language (bilingual banners). */
export function tIn(locale: Locale, key: string): string {
  return dictionaries[locale][key] ?? dictionaries.en[key] ?? key;
}

/** `t` with {name} placeholders filled in. */
export function tf(key: string, values: Record<string, string | number>): string {
  return t(key).replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? `{${k}}`));
}

/** Locale-aware number formatting. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(current === 'zh-Hant' ? 'zh-Hant-HK' : 'en', options).format(value);
}
