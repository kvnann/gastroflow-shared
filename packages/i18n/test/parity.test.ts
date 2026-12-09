import { errorCodes, localeSchema } from '@kvnann/gastroflow-contracts';
import { describe, expect, test } from 'vitest';
import { namespaces, resources, supportedLocales } from '../src/index.js';

function flatten(value: unknown, prefix = ''): Record<string, string> {
  if (typeof value === 'string') return { [prefix]: value };
  if (typeof value !== 'object' || value === null) {
    throw new Error(`Unexpected non-string value at ${prefix}`);
  }
  return Object.entries(value).reduce<Record<string, string>>(
    (acc, [key, child]) => ({ ...acc, ...flatten(child, prefix ? `${prefix}.${key}` : key) }),
    {},
  );
}

const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1] ?? '').sort();

describe('resources', () => {
  test('de and en have identical key sets per namespace', () => {
    for (const ns of namespaces) {
      expect(Object.keys(flatten(resources.de[ns])).sort()).toEqual(
        Object.keys(flatten(resources.en[ns])).sort(),
      );
    }
  });

  test('placeholders match between languages', () => {
    for (const ns of namespaces) {
      const de = flatten(resources.de[ns]);
      const en = flatten(resources.en[ns]);
      for (const [key, text] of Object.entries(de)) {
        expect(placeholders(en[key] ?? ''), `${ns}.${key}`).toEqual(placeholders(text));
      }
    }
  });

  test('no translation is empty', () => {
    for (const locale of supportedLocales) {
      for (const ns of namespaces) {
        for (const [key, text] of Object.entries(flatten(resources[locale][ns]))) {
          expect(text.trim(), `${locale}.${ns}.${key}`).not.toBe('');
        }
      }
    }
  });

  test('every API error code has a translation in every language', () => {
    for (const locale of supportedLocales) {
      for (const code of errorCodes) {
        expect(resources[locale].errors).toHaveProperty(code);
      }
    }
  });

  test('nav and email keys exist', () => {
    const nav = flatten(resources.de.nav);
    for (const key of [
      'dashboard',
      'shifts',
      'availability',
      'absences',
      'workers',
      'timeTracking',
      'payroll',
      'storeSettings',
      'activities',
      'platform',
      'collapse',
      'expand',
      'openMenu',
      'account',
      'logout',
    ]) {
      expect(nav).toHaveProperty(key);
    }
    for (const flow of ['verify', 'reset']) {
      const email = flatten(resources.de.email);
      for (const part of ['subject', 'greeting', 'action', 'expiry', 'ignore']) {
        expect(email).toHaveProperty(`${flow}.${part}`);
      }
    }
  });

  test('supported locales match the contracts locale schema', () => {
    expect([...supportedLocales]).toEqual(localeSchema.options);
  });
});
