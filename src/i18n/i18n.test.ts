import { describe, expect, it } from 'vitest';
import { detectLocale } from './i18n';

describe('detectLocale', () => {
  it('maps zh-HK / zh-TW / zh-MO to Traditional Chinese', () => {
    expect(detectLocale(['zh-HK'])).toBe('zh-Hant');
    expect(detectLocale(['zh-TW'])).toBe('zh-Hant');
    expect(detectLocale(['zh-MO'])).toBe('zh-Hant');
  });

  it('defaults to English otherwise', () => {
    expect(detectLocale(['en-US'])).toBe('en');
    expect(detectLocale(['zh-CN'])).toBe('en');
    expect(detectLocale([])).toBe('en');
  });
});
