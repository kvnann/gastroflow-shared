import { expect, test } from 'vitest';
import { vacationYearBalance, type BalanceDay } from '../src/index.js';

const approved = (...dates: string[]): BalanceDay[] =>
  dates.map((date) => ({ date, status: 'approved' }));
const range = (month: string, from: number, count: number): string[] =>
  Array.from({ length: count }, (_, i) => `${month}-${String(from + i).padStart(2, '0')}`);

const base = {
  allowanceHalfDays: 50,
  carriedOverHalfDays: 0,
  adjustmentHalfDays: 0,
  carryOverUntil: '03-31',
};

test('2026 with august and december vacation', () => {
  const balance = vacationYearBalance({
    ...base,
    year: 2026,
    days: approved(...range('2026-08', 3, 15), ...range('2026-12', 1, 8)),
    asOf: '2026-12-31',
  });
  expect(balance).toMatchObject({ taken: 46, planned: 0, remaining: 4, carryForward: 4 });
});

test('carried days are used by january vacation', () => {
  const balance = vacationYearBalance({
    ...base,
    year: 2027,
    carriedOverHalfDays: 4,
    days: approved(...range('2027-01', 4, 5)),
    asOf: '2027-01-31',
  });
  expect(balance).toMatchObject({
    carryOverUsed: 4,
    carryOverExpired: 0,
    carryOverExpiresOn: '2027-03-31',
    remaining: 44,
  });
});

test('carried days expire after the deadline', () => {
  const input = { ...base, year: 2027, carriedOverHalfDays: 4, days: [] };
  expect(vacationYearBalance({ ...input, asOf: '2027-04-01' })).toMatchObject({
    carryOverExpired: 4,
    remaining: 50,
  });
  expect(vacationYearBalance({ ...input, asOf: '2027-03-31' }).carryOverExpired).toBe(0);
});

test('a null deadline never expires', () => {
  const balance = vacationYearBalance({
    ...base,
    carryOverUntil: null,
    year: 2027,
    carriedOverHalfDays: 4,
    days: [],
    asOf: '2027-12-31',
  });
  expect(balance).toMatchObject({ carryOverExpired: 0, carryOverExpiresOn: null, remaining: 54 });
});

test('approved days after the asOf date are planned', () => {
  const balance = vacationYearBalance({
    ...base,
    year: 2026,
    days: approved('2026-05-04', '2026-09-01'),
    asOf: '2026-06-01',
  });
  expect(balance).toMatchObject({ taken: 2, planned: 2, remaining: 46 });
});

test('a requested day only changes requested', () => {
  const balance = vacationYearBalance({
    ...base,
    year: 2026,
    days: [{ date: '2026-05-04', status: 'requested' }],
    asOf: '2026-12-31',
  });
  expect(balance).toMatchObject({ requested: 2, taken: 0, planned: 0, remaining: 50 });
});

test('dates outside the year are ignored', () => {
  const balance = vacationYearBalance({
    ...base,
    year: 2026,
    days: approved('2025-12-30', '2027-01-04'),
    asOf: '2026-12-31',
  });
  expect(balance.taken).toBe(0);
});

test('an overdrawn year carries nothing forward', () => {
  const balance = vacationYearBalance({
    ...base,
    allowanceHalfDays: 2,
    year: 2026,
    days: approved('2026-05-04', '2026-05-05'),
    asOf: '2026-12-31',
  });
  expect(balance).toMatchObject({ remaining: -2, carryForward: 0 });
});

test('adjustments change the balance', () => {
  const balance = vacationYearBalance({
    ...base,
    adjustmentHalfDays: 6,
    year: 2026,
    days: [],
    asOf: '2026-06-01',
  });
  expect(balance).toMatchObject({ adjustments: 6, remaining: 56 });
});
