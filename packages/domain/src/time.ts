import { parts } from './date-parts.js';

const dayMs = 86_400_000;
const minuteMs = 60_000;
const timePattern = /^(\d{2}):(\d{2})$/;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    // Throws RangeError for an unknown zone.
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Offset of the zone from UTC in minutes at the given instant (positive east of Greenwich). */
function offsetMinutes(timeZone: string, ms: number): number {
  const wall: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(new Date(ms))) {
    if (part.type !== 'literal') wall[part.type] = Number(part.value);
  }
  const asUtc = Date.UTC(
    wall.year ?? 0,
    (wall.month ?? 1) - 1,
    wall.day ?? 1,
    wall.hour ?? 0,
    wall.minute ?? 0,
    wall.second ?? 0,
  );
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / minuteMs);
}

function timeParts(time: string): [number, number] {
  const m = timePattern.exec(time);
  const hours = m ? Number(m[1]) : NaN;
  const minutes = m ? Number(m[2]) : NaN;
  if (!m || hours > 23 || minutes > 59) {
    throw new RangeError(`Expected a wall-clock time (HH:mm), got "${time}"`);
  }
  return [hours, minutes];
}

function utcMs(date: string, minutes = 0): number {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d) + minutes * minuteMs;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function dateOfMs(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Minutes since local midnight for an `HH:mm` string. */
export function minutesOfDay(time: string): number {
  const [h, m] = timeParts(time);
  return h * 60 + m;
}

/** Formats minutes since local midnight (0–1439) as `HH:mm`. */
export function timeOfMinutes(minutes: number): string {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1439) {
    throw new RangeError(
      `Minutes of day must be an integer from 0 to 1439, got ${String(minutes)}`,
    );
  }
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/**
 * Converts a wall-clock date and time in an IANA zone to an instant. A time skipped by a
 * spring-forward change moves forward by the gap; an ambiguous time after a fall-back change
 * takes the earlier instant.
 */
export function toInstant(date: string, time: string, timeZone: string): Date {
  const local = utcMs(date, minutesOfDay(time));
  const before = offsetMinutes(timeZone, local - dayMs);
  const after = offsetMinutes(timeZone, local + dayMs);
  const first = local - before * minuteMs;
  if (before === after) return new Date(first);
  const second = local - after * minuteMs;
  const firstValid = offsetMinutes(timeZone, first) === before;
  const secondValid = offsetMinutes(timeZone, second) === after;
  if (firstValid && secondValid) return new Date(Math.min(first, second));
  if (firstValid) return new Date(first);
  if (secondValid) return new Date(second);
  return new Date(Math.max(first, second));
}

/** Wall-clock date and time of an instant in an IANA zone. */
export function localDateTime(instant: Date, timeZone: string): { date: string; time: string } {
  const shifted = instant.getTime() + offsetMinutes(timeZone, instant.getTime()) * minuteMs;
  const d = new Date(shifted);
  return { date: dateOfMs(shifted), time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
}

/**
 * Real interval of a shift in the store's zone. A shift whose end is not after its start ends
 * on the next day; `minutes` is the elapsed time, so DST change days differ from wall-clock math.
 * Returns `null` when the times give no positive length, which happens when the start or end
 * falls into the spring-forward gap (for example 02:30 to 03:00 on 2026-03-29 in Europe/Berlin).
 * Such a shift is invalid input; callers reject it instead of treating it as a rule violation.
 */
export function shiftInterval(
  shift: { date: string; startTime: string; endTime: string },
  timeZone: string,
): { start: Date; end: Date; minutes: number } | null {
  const endDate =
    minutesOfDay(shift.endTime) <= minutesOfDay(shift.startTime)
      ? addDays(shift.date, 1)
      : shift.date;
  const start = toInstant(shift.date, shift.startTime, timeZone);
  const end = toInstant(endDate, shift.endTime, timeZone);
  const minutes = Math.round((end.getTime() - start.getTime()) / minuteMs);
  return minutes > 0 ? { start, end, minutes } : null;
}

/** Real interval of a local calendar day in the zone (1380, 1440 or 1500 minutes in Berlin). */
export function dayInterval(
  date: string,
  timeZone: string,
): { start: Date; end: Date; minutes: number } {
  const start = toInstant(date, '00:00', timeZone);
  const end = toInstant(addDays(date, 1), '00:00', timeZone);
  return { start, end, minutes: Math.round((end.getTime() - start.getTime()) / minuteMs) };
}

/** The local calendar day in the zone; `now` defaults to the current instant. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return localDateTime(now, timeZone).date;
}

/** Adds (or subtracts) calendar days to a `YYYY-MM-DD` date. */
export function addDays(date: string, days: number): string {
  return dateOfMs(utcMs(date) + days * dayMs);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcMs(to) - utcMs(from)) / dayMs);
}

/** ISO weekday of a date: Monday is 1, Sunday is 7. */
export function isoWeekday(date: string): 1 | 2 | 3 | 4 | 5 | 6 | 7 {
  const day = new Date(utcMs(date)).getUTCDay();
  return (day === 0 ? 7 : day) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

/** The Monday of the ISO week containing the date. */
export function isoWeekStart(date: string): string {
  return addDays(date, 1 - isoWeekday(date));
}

/** The runtime's canonical name of an IANA zone; throws `RangeError` for an unknown zone. */
export function canonicalTimeZone(timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;
}
