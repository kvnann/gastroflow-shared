import { expect, test } from 'vitest';
import { ageOn, isMinor } from '../src/index.js';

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
