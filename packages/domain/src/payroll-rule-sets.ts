import { deepFreeze } from './deep-freeze.js';
import { parts } from './date-parts.js';

/** A surcharge window of the legal tax-free maxima: `HH:mm` bounds and the maximum in basis points. */
export interface PayrollWindow {
  readonly start: string;
  readonly end: string;
  readonly basisPoints: number;
}

/** Versioned payroll law values (§3b EStG, EFZG, MiLoG) of one country. Percentages are basis points. */
export interface PayrollRuleSet {
  readonly id: string;
  readonly country: string;
  /** First calendar day (`YYYY-MM-DD`) on which this set applies. */
  readonly validFrom: string;
  /** §3b(2) EStG: surcharges are tax-free only on a base wage up to this many cents per hour. */
  readonly surchargeBaseCapCents: number;
  /** §3b(3) Nr. 1 EStG: night work 20:00–06:00. */
  readonly nightWindow: PayrollWindow;
  /** §3b(3) Nr. 1 EStG: 40 % from 00:00 to 04:00 when the night work started before midnight. */
  readonly nightCoreWindow: PayrollWindow;
  readonly sundayBasisPoints: number;
  readonly holidayBasisPoints: number;
  /** Special days with a fixed `MM-DD` date, counted from the given time. */
  readonly specialDays: readonly {
    readonly monthDay: string;
    readonly from: string;
    readonly basisPoints: number;
  }[];
  /** §3b(3) Nr. 2 EStG: Sunday and holiday rates continue until this time on the next day. */
  readonly carryUntil: string;
  /** EFZG §3(1): sick pay for up to six weeks per illness. */
  readonly sickPayDays: number;
  /** EFZG §3(3): no sick pay claim in the first four weeks of employment. */
  readonly sickWaitingDays: number;
  /** MiLoG §22(2): minors are excluded from the minimum wage. */
  readonly minimumWageMinAge: number;
}

const de2026: PayrollRuleSet = {
  id: 'DE-2026-01',
  country: 'DE',
  validFrom: '2026-01-01',
  surchargeBaseCapCents: 5000,
  nightWindow: { start: '20:00', end: '06:00', basisPoints: 2500 },
  nightCoreWindow: { start: '00:00', end: '04:00', basisPoints: 4000 },
  sundayBasisPoints: 5000,
  holidayBasisPoints: 12500,
  specialDays: [
    { monthDay: '12-24', from: '14:00', basisPoints: 15000 },
    { monthDay: '12-25', from: '00:00', basisPoints: 15000 },
    { monthDay: '12-26', from: '00:00', basisPoints: 15000 },
    { monthDay: '05-01', from: '00:00', basisPoints: 15000 },
    { monthDay: '12-31', from: '14:00', basisPoints: 12500 },
  ],
  carryUntil: '04:00',
  sickPayDays: 42,
  sickWaitingDays: 28,
  minimumWageMinAge: 18,
};

/** Payroll rule sets by country code, oldest first. Values are frozen. */
export const payrollRuleSets: Readonly<Record<string, readonly PayrollRuleSet[]>> = deepFreeze({
  DE: [de2026],
});

/**
 * Returns the payroll rule set in force on a date: the latest set of the country whose `validFrom`
 * is not after the date. Throws `RangeError` for an unknown country or a date before the first set.
 */
export function payrollRulesFor(country: string, date: string): PayrollRuleSet {
  parts(date);
  const sets = Object.hasOwn(payrollRuleSets, country) ? payrollRuleSets[country] : undefined;
  if (!sets) throw new RangeError(`No payroll rules for country "${country}"`);
  let found: PayrollRuleSet | undefined;
  for (const set of sets) if (set.validFrom <= date) found = set;
  if (!found) throw new RangeError(`No payroll rules for "${country}" on ${date}`);
  return found;
}
