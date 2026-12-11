import { expect, test } from 'vitest';
import { validatePin } from '../src/index.js';

test.each(['0000', '1234', '3210', '9876', '0123'])('pin %s too simple', (p) => {
  expect(validatePin(p)).toEqual({ ok: false, reason: 'TOO_SIMPLE' });
});
test.each(['123', '12345', '12a4', ' 1357'])('pin %s bad format', (p) => {
  expect(validatePin(p)).toEqual({ ok: false, reason: 'FORMAT' });
});
test('pin 1357 ok', () => {
  expect(validatePin('1357')).toEqual({ ok: true });
});

test.each(['9012', '7890', '8901'])(
  'pin %s is accepted (only strict numeric steps are too simple)',
  (p) => {
    expect(validatePin(p)).toEqual({ ok: true });
  },
);
