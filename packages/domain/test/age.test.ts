import { expect, test } from 'vitest';
import { ageOn, ageThresholdDates, isMinor, laborRulesFor } from '../src/index.js';

test('turns 18 on the birthday', () => {
  expect(isMinor('2008-12-10', '2026-12-09')).toBe(true);
  expect(isMinor('2008-12-10', '2026-12-10')).toBe(false);
  expect(ageOn('2008-02-29', '2026-02-28')).toBe(17);
});

test('leap day birthday is reached on 1 March in common years', () => {
  expect(ageOn('2008-02-29', '2026-03-01')).toBe(18);
});

test('rejects non-date input', () => {
  expect(() => ageOn('2008-12-10T00:00:00Z', '2026-12-10')).toThrow(RangeError);
});

test.each(['2026-02-30', '2026-13-01', '2026-00-10', '2023-02-29'])(
  'rejects impossible date %s',
  (d) => {
    expect(() => ageOn(d, '2026-12-10')).toThrow(RangeError);
    expect(() => ageOn('2000-01-01', d)).toThrow(RangeError);
  },
);

test('accepts a real leap day', () => {
  expect(ageOn('2024-02-29', '2026-12-10')).toBe(2);
});

test('age threshold dates', () => {
  const rules = laborRulesFor('DE', '2026-01-01');
  expect(ageThresholdDates('2010-02-28', rules)).toEqual({
    adultFrom: '2028-02-28',
    relaxedFrom: '2026-02-28',
  });
  expect(ageThresholdDates('2008-02-29', rules).adultFrom).toBe('2026-03-01');
  expect(ageThresholdDates('2008-02-29', rules).relaxedFrom).toBe('2024-02-29');
});
