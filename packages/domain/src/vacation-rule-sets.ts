import { parts } from './date-parts.js';

/** Versioned vacation law values (BUrlG, JArbSchG §19) of one country. */
export interface VacationRuleSet {
  readonly id: string;
  readonly country: string;
  /** First calendar day (`YYYY-MM-DD`) on which this set applies. */
  readonly validFrom: string;
  /** Number of working days (Werktage) per week the statutory minimum is stated for. */
  readonly baseDaysPerWeek: number;
  readonly adultMinimumDays: number;
  /** Minimum days for minors by age on 1 January, ascending by `belowAge`. */
  readonly minorMinimumDays: readonly { readonly belowAge: number; readonly days: number }[];
  /** Months of employment before the full statutory claim arises (BUrlG §4). */
  readonly waitingPeriodMonths: number;
  /** Default carry-over deadline as `MM-DD` of the following year. */
  readonly defaultCarryOverUntil: string;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const de2026: VacationRuleSet = {
  id: 'DE-2026-01',
  country: 'DE',
  validFrom: '2026-01-01',
  baseDaysPerWeek: 6,
  adultMinimumDays: 24,
  minorMinimumDays: [
    { belowAge: 16, days: 30 },
    { belowAge: 17, days: 27 },
    { belowAge: 18, days: 25 },
  ],
  waitingPeriodMonths: 6,
  defaultCarryOverUntil: '03-31',
};

/** Vacation rule sets by country code, oldest first. Values are frozen. */
export const vacationRuleSets: Readonly<Record<string, readonly VacationRuleSet[]>> = deepFreeze({
  DE: [de2026],
});

/**
 * Returns the rule set in force on a date: the latest set of the country whose `validFrom` is not
 * after the date. Throws `RangeError` for an unknown country or a date before the first set.
 */
export function vacationRulesFor(country: string, date: string): VacationRuleSet {
  parts(date);
  const sets = Object.hasOwn(vacationRuleSets, country) ? vacationRuleSets[country] : undefined;
  if (!sets) throw new RangeError(`No vacation rules for country "${country}"`);
  let found: VacationRuleSet | undefined;
  for (const set of sets) if (set.validFrom <= date) found = set;
  if (!found) throw new RangeError(`No vacation rules for "${country}" on ${date}`);
  return found;
}
