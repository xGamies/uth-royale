// Self-hosted fonts via Fontsource (SIL OFL 1.1, see ASSETS.md).
// Canvas text (felt, chips) does not trigger web-font downloads by itself, so we ask the
// browser to load the faces and the exact characters we draw before painting.
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/noto-serif-tc/600.css';
import '@fontsource/noto-sans-tc/400.css';
import '@fontsource/noto-sans-tc/600.css';
import en from '../i18n/en.json';
import zhHant from '../i18n/zh-Hant.json';
import type { Locale } from '../i18n/i18n';

const FACES = [
  '600 32px "Cormorant Garamond"',
  '700 32px "Cormorant Garamond"',
  '400 32px "Inter"',
  '600 32px "Inter"',
  '600 32px "Noto Serif TC"',
  '400 32px "Noto Sans TC"',
  '600 32px "Noto Sans TC"',
];

/** Every character any dictionary can draw, so CJK unicode-range subsets get fetched. */
function sampleText(locale: Locale): string {
  const dict: Record<string, string> = locale === 'zh-Hant' ? zhHant : en;
  // Brand strings appear in both languages on the felt.
  return [...new Set([...Object.values(dict).join(''), ...zhHant['felt.brandHan'], ...'0123456789:×AKQJ'])].join('');
}

/** Resolves when the fonts for a locale are ready, or after `timeoutMs` (we never block the game on fonts). */
export async function ensureFonts(locale: Locale, timeoutMs = 4000): Promise<void> {
  if (!('fonts' in document)) return;
  const text = sampleText(locale);
  const load = Promise.allSettled(FACES.map((face) => document.fonts.load(face, text)));
  await Promise.race([load, new Promise((r) => setTimeout(r, timeoutMs))]);
}
