import { parts } from './date-parts.js';
import type { LaborRuleSet } from './labor-rule-sets.js';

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

function birthdayIn(birthDate: string, years: number): string {
  const [by, bm, bd] = parts(birthDate);
  const year = by + years;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  // A 29 February birthday is reached on 1 March in common years, as in `ageOn`.
  if (bm === 2 && bd === 29 && !leap) return `${String(year).padStart(4, '0')}-03-01`;
  return `${String(year).padStart(4, '0')}-${String(bm).padStart(2, '0')}-${String(bd).padStart(2, '0')}`;
}

/** First dates on which the person counts as an adult and may work the relaxed minor hours. */
export function ageThresholdDates(
  birthDate: string,
  rules: LaborRuleSet,
): { adultFrom: string; relaxedFrom: string } {
  return {
    adultFrom: birthdayIn(birthDate, rules.adultFromAge),
    relaxedFrom: birthdayIn(birthDate, rules.minor.window.relaxedFromAge),
  };
}
