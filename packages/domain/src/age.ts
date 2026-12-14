import { parts } from './date-parts.js';

/** Full years between a birth date and a date, using calendar arithmetic without time zones. */
export function ageOn(birthDate: string, onDate: string): number {
  const [by, bm, bd] = parts(birthDate);
  const [y, m, d] = parts(onDate);
  // A 29 February birthday is not reached before 1 March in common years.
  const birthdayPassed = m > bm || (m === bm && d >= bd);
  return y - by - (birthdayPassed ? 0 : 1);
}

/** Tells whether the person is under 18 on the given date. */
export function isMinor(birthDate: string, onDate: string): boolean {
  return ageOn(birthDate, onDate) < 18;
}
