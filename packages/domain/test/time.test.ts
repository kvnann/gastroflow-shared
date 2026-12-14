import { expect, test } from 'vitest';
import {
  addDays,
  canonicalTimeZone,
  dayInterval,
  daysBetween,
  isoWeekday,
  isoWeekStart,
  localDateTime,
  minutesOfDay,
  shiftInterval,
  timeOfMinutes,
  toInstant,
  todayIn,
} from '../src/index.js';

const tz = 'Europe/Berlin';

test('summer and winter offsets', () => {
  expect(toInstant('2026-07-01', '09:00', tz).toISOString()).toBe('2026-07-01T07:00:00.000Z');
  expect(toInstant('2026-12-14', '09:00', tz).toISOString()).toBe('2026-12-14T08:00:00.000Z');
});
test('spring gap moves forward', () => {
  expect(toInstant('2026-03-29', '02:30', tz).toISOString()).toBe('2026-03-29T01:30:00.000Z');
});
test('autumn ambiguity takes the earlier instant', () => {
  expect(toInstant('2026-10-25', '02:30', tz).toISOString()).toBe('2026-10-25T00:30:00.000Z');
});
test.each([
  ['2026-03-28', 420],
  ['2026-10-24', 540],
  ['2026-12-14', 480],
])('night shift from %s lasts %i minutes', (date, minutes) => {
  expect(shiftInterval({ date, startTime: '22:00', endTime: '06:00' }, tz)?.minutes).toBe(minutes);
});
test.each([
  ['2026-03-29', 1380],
  ['2026-10-25', 1500],
  ['2026-12-14', 1440],
])('day %s has %i minutes', (d, m) => {
  expect(dayInterval(d, tz).minutes).toBe(m);
});
test('local date of an instant just after midnight', () => {
  expect(localDateTime(new Date('2026-12-14T23:30:00Z'), tz)).toEqual({
    date: '2026-12-15',
    time: '00:30',
  });
});
test('today follows the store zone', () => {
  expect(todayIn(tz, new Date('2026-12-14T23:30:00Z'))).toBe('2026-12-15');
});
test('weeks start on Monday', () => {
  expect(isoWeekday('2026-12-14')).toBe(1);
  expect(isoWeekday('2026-12-20')).toBe(7);
  expect(isoWeekStart('2026-12-20')).toBe('2026-12-14');
  expect(isoWeekStart('2027-01-01')).toBe('2026-12-28');
});
test('date arithmetic crosses years and leap days', () => {
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  expect(daysBetween('2026-12-14', '2027-01-10')).toBe(27);
});
test('minutes of day and back', () => {
  expect(minutesOfDay('09:30')).toBe(570);
  expect(timeOfMinutes(570)).toBe('09:30');
  expect(timeOfMinutes(1439)).toBe('23:59');
  expect(() => timeOfMinutes(1440)).toThrow(RangeError);
});
test('zone aliases compare equal', () => {
  expect(canonicalTimeZone('Europe/Kiev')).toBe(canonicalTimeZone('Europe/Kyiv'));
});
test('bad input', () => {
  expect(() => toInstant('2026-02-30', '09:00', tz)).toThrow(RangeError);
  expect(() => toInstant('2026-02-01', '24:00', tz)).toThrow(RangeError);
  expect(() => canonicalTimeZone('Mars/Olympus')).toThrow(RangeError);
});

test.each([
  ['02:30', '03:00'],
  ['02:00', '03:00'],
])('shift %s–%s on the spring-forward day has no positive length', (startTime, endTime) => {
  expect(shiftInterval({ date: '2026-03-29', startTime, endTime }, tz)).toBeNull();
});
