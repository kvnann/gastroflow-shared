import { describe, expect, test } from 'vitest';
import { defaultLocale, resolveLocale } from '../src/index.js';

describe('resolveLocale', () => {
  test('maps regional tags to their language', () => {
    expect(resolveLocale('de-AT')).toBe('de');
    expect(resolveLocale('en-GB')).toBe('en');
  });

  test('is case-insensitive', () => {
    expect(resolveLocale('EN-us')).toBe('en');
    expect(resolveLocale('DE')).toBe('de');
  });

  test('falls back to the default for unsupported, empty or garbage input', () => {
    expect(defaultLocale).toBe('de');
    for (const input of ['fr', '', '   ', '???', ';;;', null, undefined]) {
      expect(resolveLocale(input)).toBe('de');
    }
  });

  test('picks the first supported language of an Accept-Language header by weight', () => {
    expect(resolveLocale('fr-CH, en;q=0.8, de;q=0.7')).toBe('en');
    expect(resolveLocale('de;q=0.5, en;q=0.9')).toBe('en');
    expect(resolveLocale('en;q=0.5, de;q=0.5')).toBe('en');
    expect(resolveLocale('fr, es;q=0.9')).toBe('de');
  });

  test('ignores entries with q=0 and malformed weights', () => {
    expect(resolveLocale('en;q=0, de;q=0.1')).toBe('de');
    expect(resolveLocale('en;q=abc')).toBe('en');
  });
});
