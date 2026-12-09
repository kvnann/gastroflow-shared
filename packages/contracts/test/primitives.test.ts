import { describe, expect, test } from 'vitest';
import {
  emailSchema,
  isoDateSchema,
  localeSchema,
  localTimeSchema,
  moneyCentsSchema,
  passwordSchema,
  uuidSchema,
} from '../src/index.js';

describe('primitives', () => {
  test('isoDate rejects impossible dates', () => {
    expect(isoDateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(isoDateSchema.safeParse('2028-02-29').success).toBe(true);
    expect(isoDateSchema.safeParse('2026-2-3').success).toBe(false);
    expect(isoDateSchema.parse('2026-12-09')).toBe('2026-12-09');
  });
  test('localTime bounds', () => {
    expect(localTimeSchema.safeParse('23:59').success).toBe(true);
    expect(localTimeSchema.safeParse('00:00').success).toBe(true);
    expect(localTimeSchema.safeParse('24:00').success).toBe(false);
    expect(localTimeSchema.safeParse('7:00').success).toBe(false);
    expect(localTimeSchema.safeParse('12:60').success).toBe(false);
  });
  test('email is trimmed and lower-cased', () => {
    expect(emailSchema.parse('  Mia.Schneider@Example.COM ')).toBe('mia.schneider@example.com');
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    expect(emailSchema.safeParse(`${'a'.repeat(250)}@example.com`).success).toBe(false);
  });
  test('password length bounds', () => {
    expect(passwordSchema.safeParse('a'.repeat(9)).success).toBe(false);
    expect(passwordSchema.safeParse('a'.repeat(10)).success).toBe(true);
    expect(passwordSchema.safeParse('a'.repeat(128)).success).toBe(true);
    expect(passwordSchema.safeParse('a'.repeat(129)).success).toBe(false);
  });
  test('uuid accepts any RFC 4122 version', () => {
    expect(uuidSchema.safeParse('6ba7b810-9dad-11d1-80b4-00c04fd430c8').success).toBe(true);
    expect(uuidSchema.safeParse('f47ac10b-58cc-4372-a567-0e02b2c3d479').success).toBe(true);
    expect(uuidSchema.safeParse('nope').success).toBe(false);
  });
  test('locale is de or en', () => {
    expect(localeSchema.safeParse('de').success).toBe(true);
    expect(localeSchema.safeParse('fr').success).toBe(false);
  });
  test('moneyCents is a non-negative safe integer', () => {
    expect(moneyCentsSchema.safeParse(0).success).toBe(true);
    expect(moneyCentsSchema.safeParse(1250).success).toBe(true);
    expect(moneyCentsSchema.safeParse(-1).success).toBe(false);
    expect(moneyCentsSchema.safeParse(1.5).success).toBe(false);
    expect(moneyCentsSchema.safeParse(Number.MAX_SAFE_INTEGER + 1).success).toBe(false);
  });
});
