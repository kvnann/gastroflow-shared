import { deepFreeze } from './deep-freeze.js';
import { parts } from './date-parts.js';

/** Versioned legal values for recording working time in one country. */
export interface TimeRecordingRuleSet {
  readonly id: string;
  readonly country: string;
  /** First calendar day (`YYYY-MM-DD`) on which this set applies. */
  readonly validFrom: string;
  /** Shortest rest that counts as a break (ArbZG §4 sentence 2). */
  readonly breakBlockMinutes: number;
}

const de2026: TimeRecordingRuleSet = {
  id: 'DE-2026-01',
  country: 'DE',
  validFrom: '2026-01-01',
  breakBlockMinutes: 15,
};

/** Time recording rule sets by country code, oldest first. Values are frozen. */
export const timeRecordingRuleSets: Readonly<Record<string, readonly TimeRecordingRuleSet[]>> =
  deepFreeze({ DE: [de2026] });

/**
 * Returns the rule set in force on a date. Throws `RangeError` for an unknown country or a date
 * before the first set.
 */
export function timeRecordingRulesFor(country: string, date: string): TimeRecordingRuleSet {
  parts(date);
  const sets = Object.hasOwn(timeRecordingRuleSets, country)
    ? timeRecordingRuleSets[country]
    : undefined;
  if (!sets) throw new RangeError(`No time recording rules for country "${country}"`);
  let found: TimeRecordingRuleSet | undefined;
  for (const set of sets) if (set.validFrom <= date) found = set;
  if (!found) throw new RangeError(`No time recording rules for "${country}" on ${date}`);
  return found;
}
