import { expect, test } from 'vitest';
import { monthLockDue, monthOf, monthRange } from '../src/index.js';

test('monthOf', () => {
  expect(monthOf('2026-01-31')).toBe('2026-01');
  expect(() => monthOf('2026-02-30')).toThrow(RangeError);
});

test.each([
  ['2028-02', '2028-02-01', '2028-02-29'],
  ['2026-02', '2026-02-01', '2026-02-28'],
  ['2026-12', '2026-12-01', '2026-12-31'],
])('monthRange(%s)', (month, from, to) => {
  expect(monthRange(month)).toEqual({ from, to });
});

test.each([
  ['2026-01', '2026-01-31T23:00:00.000Z'],
  ['2026-03', '2026-03-31T22:00:00.000Z'],
  ['2026-10', '2026-10-31T23:00:00.000Z'],
  ['2026-12', '2026-12-31T23:00:00.000Z'],
])('monthLockDue(%s, Europe/Berlin)', (month, iso) => {
  expect(monthLockDue(month, 'Europe/Berlin').toISOString()).toBe(iso);
});

test.each(['2026-13', '2026-00', '2026-1', '26-01', '2026-01-01'])('rejects month %s', (month) => {
  expect(() => monthLockDue(month, 'Europe/Berlin')).toThrow(RangeError);
  expect(() => monthRange(month)).toThrow(RangeError);
});
