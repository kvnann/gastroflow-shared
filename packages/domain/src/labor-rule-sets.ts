import { parts } from './date-parts.js';

/** Minimum break once working time exceeds `afterMinutes`. */
export interface BreakStep {
  readonly afterMinutes: number;
  readonly minBreak: number;
}

/** Versioned labor law values (ArbZG for adults, JArbSchG for minors) of one country. */
export interface LaborRuleSet {
  readonly id: string;
  readonly country: string;
  /** First calendar day (`YYYY-MM-DD`) on which this set applies. */
  readonly validFrom: string;
  /** Age of majority: younger people fall under the minor rules (JArbSchG §2). */
  readonly adultFromAge: number;
  readonly adult: {
    readonly maxDailyMinutes: number;
    readonly breaks: readonly BreakStep[];
    readonly restMinutes: { readonly min: number; readonly max: number; readonly default: number };
    readonly softWeeklyMinutes: number;
    readonly freeSundaysPerYear: number;
  };
  readonly minor: {
    readonly maxDailyMinutes: number;
    readonly maxWeeklyMinutes: number;
    readonly maxDaysPerWeek: number;
    readonly restMinutes: number;
    readonly breaks: readonly BreakStep[];
    /** Allowed working hours as minutes since local midnight. */
    readonly window: {
      readonly startMinutes: number;
      readonly endMinutes: number;
      readonly relaxedFromAge: number;
      readonly relaxedEndMinutes: number;
    };
  };
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const de2026: LaborRuleSet = {
  id: 'DE-2026-01',
  country: 'DE',
  validFrom: '2026-01-01',
  adultFromAge: 18,
  adult: {
    maxDailyMinutes: 600,
    breaks: [
      { afterMinutes: 360, minBreak: 30 },
      { afterMinutes: 540, minBreak: 45 },
    ],
    restMinutes: { min: 600, max: 660, default: 660 },
    softWeeklyMinutes: 2880,
    freeSundaysPerYear: 15,
  },
  minor: {
    maxDailyMinutes: 480,
    maxWeeklyMinutes: 2400,
    maxDaysPerWeek: 5,
    restMinutes: 720,
    breaks: [
      { afterMinutes: 270, minBreak: 30 },
      { afterMinutes: 360, minBreak: 60 },
    ],
    // JArbSchG §14(2): 16+ in gastronomy until 22:00, younger until 20:00.
    window: { startMinutes: 360, endMinutes: 1200, relaxedFromAge: 16, relaxedEndMinutes: 1320 },
  },
};

/** Labor rule sets by country code, oldest first. Values are frozen. */
export const laborRuleSets: Readonly<Record<string, readonly LaborRuleSet[]>> = deepFreeze({
  DE: [de2026],
});

/**
 * Returns the rule set in force on a date: the latest set of the country whose `validFrom` is not
 * after the date. Throws `RangeError` for an unknown country or a date before the first set.
 */
export function laborRulesFor(country: string, date: string): LaborRuleSet {
  parts(date);
  const sets = Object.hasOwn(laborRuleSets, country) ? laborRuleSets[country] : undefined;
  if (!sets) throw new RangeError(`No labor rules for country "${country}"`);
  let found: LaborRuleSet | undefined;
  for (const set of sets) if (set.validFrom <= date) found = set;
  if (!found) throw new RangeError(`No labor rules for "${country}" on ${date}`);
  return found;
}
