/* eslint-disable @typescript-eslint/no-deprecated -- the deprecated wrapper stays covered until removal */
import { expect, test } from 'vitest';
import {
  countVacationDays,
  defaultWorkingWeekdays,
  fromHalfDays,
  minimumVacationDays,
  publicHolidays,
  statutoryMinimumHalfDays,
  toHalfDays,
  vacationDates,
  vacationEntitlement,
  vacationRulesFor,
  vacationRuleSets,
  type ContractPeriod,
  type Weekday,
} from '../src/index.js';

const rules = vacationRulesFor('DE', '2026-01-01');
const holidaySet = (region: string, year: number): Set<string> =>
  new Set(publicHolidays(region, year).map((h) => h.date));
const berlin2026 = holidaySet('DE-BE', 2026);
const monToFri: Weekday[] = [1, 2, 3, 4, 5];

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

test.each([
  [5, 40],
  [6, 48],
  [3, 24],
  [1, 8],
])('adult statutory minimum for %i days/week is %i half-days', (workingDaysPerWeek, expected) => {
  expect(statutoryMinimumHalfDays({ workingDaysPerWeek, birthDate: null, year: 2026, rules })).toBe(
    expected,
  );
});

test.each([
  ['2010-06-01', 50],
  ['2009-06-01', 45],
  ['2008-06-01', 42],
  ['2008-01-01', 40],
])('minor born %s gets %i half-days in 2026', (birthDate, expected) => {
  expect(statutoryMinimumHalfDays({ workingDaysPerWeek: 5, birthDate, year: 2026, rules })).toBe(
    expected,
  );
});

test('half-day conversion', () => {
  expect(toHalfDays(12.5)).toBe(25);
  expect(fromHalfDays(25)).toBe(12.5);
  expect(() => toHalfDays(0.3)).toThrow(RangeError);
});

test('rule set lookup', () => {
  expect(() => vacationRulesFor('DE', '2025-12-31')).toThrow(RangeError);
  expect(() => vacationRulesFor('FR', '2026-12-31')).toThrow(RangeError);
  expect(Object.isFrozen(vacationRulesFor('DE', '2026-12-14').minorMinimumDays)).toBe(true);
  expect(Object.isFrozen(vacationRuleSets.DE)).toBe(true);
});

test('default working weekdays', () => {
  expect(defaultWorkingWeekdays(5)).toEqual([1, 2, 3, 4, 5]);
  expect(defaultWorkingWeekdays(3)).toEqual([1, 2, 3]);
});

test('vacation across easter counts holidays out', () => {
  const base = { from: '2026-03-30', to: '2026-04-10', holidays: berlin2026 };
  expect(countVacationDays({ ...base, workingWeekdays: monToFri })).toBe(8);
  expect(countVacationDays({ ...base, workingWeekdays: [5, 6, 7] })).toBe(3);
});

test('sick dates inside vacation are not counted', () => {
  expect(
    countVacationDays({
      from: '2026-03-30',
      to: '2026-04-10',
      workingWeekdays: monToFri,
      holidays: berlin2026,
      excludedDates: new Set(['2026-03-31', '2026-04-01']),
    }),
  ).toBe(6);
});

test('counting rejects a reversed range', () => {
  expect(() =>
    countVacationDays({
      from: '2026-04-10',
      to: '2026-04-09',
      workingWeekdays: monToFri,
      holidays: berlin2026,
    }),
  ).toThrow(RangeError);
});

test('vacation across the year boundary', () => {
  const holidays = new Set([...berlin2026, ...holidaySet('DE-BE', 2027)]);
  const dates = vacationDates({
    from: '2026-12-21',
    to: '2027-01-08',
    workingWeekdays: monToFri,
    holidays,
  });
  expect(dates.filter((d) => d.startsWith('2026'))).toHaveLength(8);
  expect(dates.filter((d) => d.startsWith('2027'))).toHaveLength(5);
  expect([...dates].sort()).toEqual(dates);
});

const contract = (over: Partial<ContractPeriod> = {}): ContractPeriod => ({
  validFrom: '2020-01-01',
  validTo: null,
  vacationDaysPerYear: 25,
  workingDaysPerWeek: 5,
  ...over,
});
const entitlement = (
  over: Partial<Parameters<typeof vacationEntitlement>[0]> = {},
): ReturnType<typeof vacationEntitlement> =>
  vacationEntitlement({
    year: 2026,
    employmentStart: '2020-01-01',
    employmentEnd: null,
    contracts: [contract()],
    birthDate: null,
    rules,
    ...over,
  });

test('full year entitlement', () => {
  expect(entitlement()).toMatchObject({ halfDays: 50, fullMonths: 12, proRata: false });
});

test('joiner in march keeps the full statutory minimum', () => {
  expect(
    entitlement({
      employmentStart: '2026-03-15',
      contracts: [contract({ validFrom: '2026-03-15' })],
    }),
  ).toEqual({
    halfDays: 40,
    statutoryHalfDays: 40,
    contractualHalfDays: 38,
    fullMonths: 9,
    proRata: true,
  });
});

test('joiner whose waiting period ends on 31 december keeps the full minimum', () => {
  expect(
    entitlement({
      employmentStart: '2026-07-01',
      contracts: [contract({ validFrom: '2026-07-01' })],
    }).halfDays,
  ).toBe(40);
});

test('joiner on 2 july is pro-rated and rounded up to half-days', () => {
  expect(
    entitlement({
      employmentStart: '2026-07-02',
      contracts: [contract({ validFrom: '2026-07-02' })],
    }),
  ).toMatchObject({ halfDays: 21, statutoryHalfDays: 17, contractualHalfDays: 21 });
});

test('leaver in the first half is pro-rated', () => {
  expect(entitlement({ employmentEnd: '2026-06-30' }).halfDays).toBe(25);
});

test('leaver in the second half keeps the full minimum', () => {
  expect(entitlement({ employmentEnd: '2026-07-31' }).halfDays).toBe(40);
});

test('part-time joiner', () => {
  expect(
    entitlement({
      employmentStart: '2026-07-02',
      contracts: [
        contract({ validFrom: '2026-07-02', vacationDaysPerYear: 12, workingDaysPerWeek: 3 }),
      ],
    }).halfDays,
  ).toBe(10);
});

test('contract change in the middle of the year', () => {
  expect(
    entitlement({
      contracts: [
        contract({ validTo: '2026-06-30' }),
        contract({ validFrom: '2026-07-01', vacationDaysPerYear: 30 }),
      ],
    }).halfDays,
  ).toBe(55);
});

test('no employment in the year gives zeros', () => {
  expect(entitlement({ employmentStart: '2027-01-01' })).toEqual({
    halfDays: 0,
    statutoryHalfDays: 0,
    contractualHalfDays: 0,
    fullMonths: 0,
    proRata: false,
  });
  expect(entitlement({ employmentEnd: '2025-12-31' }).halfDays).toBe(0);
});
