import { expect, test } from 'vitest';
import {
  easterSunday,
  holidayRules,
  holidayRegions,
  isPublicHoliday,
  publicHolidays,
  publicHolidaysBetween,
} from '../src/index.js';

test.each([
  [2026, '2026-04-05'],
  [2027, '2027-03-28'],
  [2028, '2028-04-16'],
  [2038, '2038-04-25'],
  [2024, '2024-03-31'],
])('easter sunday %i is %s', (year, date) => {
  expect(easterSunday(year)).toBe(date);
});

test('lists the 16 states', () => {
  expect(holidayRegions).toHaveLength(16);
  expect(holidayRegions[0]).toBe('DE-BW');
  expect(holidayRegions[15]).toBe('DE-TH');
});

test('berlin 2026 has ten holidays in date order', () => {
  expect(publicHolidays('DE-BE', 2026)).toEqual([
    { date: '2026-01-01', key: 'new_year' },
    { date: '2026-03-08', key: 'womens_day' },
    { date: '2026-04-03', key: 'good_friday' },
    { date: '2026-04-06', key: 'easter_monday' },
    { date: '2026-05-01', key: 'labour_day' },
    { date: '2026-05-14', key: 'ascension' },
    { date: '2026-05-25', key: 'whit_monday' },
    { date: '2026-10-03', key: 'german_unity' },
    { date: '2026-12-25', key: 'christmas_day' },
    { date: '2026-12-26', key: 'boxing_day' },
  ]);
});

test.each([
  ['DE-BY', 12],
  ['DE-SN', 11],
  ['DE-BB', 12],
  ['DE-HE', 12],
  ['DE-TH', 11],
  ['DE-SL', 12],
  ['DE-MV', 11],
  ['DE-NW', 11],
  ['DE-HH', 10],
])('%s has %i holidays in 2026', (region, count) => {
  expect(publicHolidays(region, 2026)).toHaveLength(count);
});

test('state specific holidays 2026', () => {
  const keys = (region: string): string[] => publicHolidays(region, 2026).map((h) => h.key);
  expect(keys('DE-BY')).toContain('epiphany');
  expect(keys('DE-BY')).toContain('all_saints');
  expect(keys('DE-BY')).not.toContain('assumption_day');
  expect(keys('DE-SN')).toContain('repentance_day');
  expect(keys('DE-BB')).toContain('easter_sunday');
  expect(keys('DE-TH')).toContain('world_childrens_day');
  expect(keys('DE-SL')).toContain('assumption_day');
  const dates = (region: string, key: string): string | undefined =>
    publicHolidays(region, 2026).find((h) => h.key === key)?.date;
  expect(dates('DE-BY', 'corpus_christi')).toBe('2026-06-04');
  expect(dates('DE-SN', 'repentance_day')).toBe('2026-11-18');
  expect(dates('DE-BB', 'whit_sunday')).toBe('2026-05-24');
  expect(dates('DE-TH', 'world_childrens_day')).toBe('2026-09-20');
  expect(dates('DE-SL', 'assumption_day')).toBe('2026-08-15');
});

test('movable dates in 2027', () => {
  expect(publicHolidays('DE-BE', 2027).find((h) => h.key === 'good_friday')?.date).toBe(
    '2027-03-26',
  );
  expect(publicHolidays('DE-BY', 2027).find((h) => h.key === 'corpus_christi')?.date).toBe(
    '2027-05-27',
  );
  expect(publicHolidays('DE-SN', 2027).find((h) => h.key === 'repentance_day')?.date).toBe(
    '2027-11-17',
  );
});

test('womens day in mecklenburg-vorpommern starts in 2023', () => {
  expect(publicHolidays('DE-MV', 2022).some((h) => h.key === 'womens_day')).toBe(false);
  expect(publicHolidays('DE-MV', 2023).some((h) => h.key === 'womens_day')).toBe(true);
});

test('holidays between two dates across a year boundary', () => {
  expect(publicHolidaysBetween('DE-BE', '2026-12-20', '2027-01-03')).toEqual([
    { date: '2026-12-25', key: 'christmas_day' },
    { date: '2026-12-26', key: 'boxing_day' },
    { date: '2027-01-01', key: 'new_year' },
  ]);
});

test('isPublicHoliday', () => {
  expect(isPublicHoliday('DE-BE', '2026-12-25')).toBe(true);
  expect(isPublicHoliday('DE-BE', '2026-12-24')).toBe(false);
});

test('rejects unknown region and unsupported years', () => {
  expect(() => publicHolidays('DE-XX', 2026)).toThrow(RangeError);
  expect(() => publicHolidays('DE-BE', 2019)).toThrow(RangeError);
  expect(() => publicHolidays('DE-BE', 2100)).toThrow(RangeError);
});

test('rule table is frozen', () => {
  expect(Object.isFrozen(holidayRules.DE)).toBe(true);
});
