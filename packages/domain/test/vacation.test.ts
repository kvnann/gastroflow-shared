import { expect, test } from 'vitest';
import { minimumVacationDays } from '../src/index.js';

test.each([
  [5, 20],
  [6, 24],
  [3, 12],
  [1, 4],
])('vacation minimum %i days/week → %i', (d, v) => {
  expect(minimumVacationDays(d)).toBe(v);
});

test('vacation minimum rejects 7', () => {
  expect(() => minimumVacationDays(7)).toThrow(RangeError);
});
