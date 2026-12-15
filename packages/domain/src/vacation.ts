import { ageOn } from './age.js';
import { parts } from './date-parts.js';
import { addDays, daysBetween, isoWeekday } from './time.js';
import { vacationRulesFor, type VacationRuleSet } from './vacation-rule-sets.js';

/** ISO weekday: Monday is 1, Sunday is 7. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Converts days (a multiple of 0.5) to half-days; throws `RangeError` otherwise. */
export function toHalfDays(days: number): number {
  const halfDays = days * 2;
  if (!Number.isInteger(halfDays)) {
    throw new RangeError(`Vacation days must be a multiple of 0.5, got ${String(days)}`);
  }
  return halfDays;
}

/** Converts half-days to days. */
export function fromHalfDays(halfDays: number): number {
  return halfDays / 2;
}

function assertWorkingDays(workingDaysPerWeek: number): void {
  if (!Number.isInteger(workingDaysPerWeek) || workingDaysPerWeek < 1 || workingDaysPerWeek > 6) {
    throw new RangeError('workingDaysPerWeek must be an integer between 1 and 6');
  }
}

/**
 * Statutory minimum vacation per year in half-days (BUrlG §3), rounded up to the next half-day.
 * Minors get the value of their age on 1 January of the year (JArbSchG §19).
 */
export function statutoryMinimumHalfDays(input: {
  workingDaysPerWeek: number;
  birthDate: string | null;
  year: number;
  rules: VacationRuleSet;
}): number {
  const { workingDaysPerWeek, birthDate, year, rules } = input;
  assertWorkingDays(workingDaysPerWeek);
  let days = rules.adultMinimumDays;
  if (birthDate !== null) {
    // JArbSchG §19: age at the start of the calendar year.
    const age = ageOn(birthDate, `${String(year).padStart(4, '0')}-01-01`);
    const minor = rules.minorMinimumDays.find((step) => age < step.belowAge);
    if (minor) days = minor.days;
  }
  return Math.ceil((2 * days * workingDaysPerWeek) / rules.baseDaysPerWeek);
}

/**
 * Statutory minimum vacation days per year of an adult (BUrlG §3).
 *
 * @deprecated Use `statutoryMinimumHalfDays`, which also covers minors and half-days.
 */
export function minimumVacationDays(workingDaysPerWeek: number): number {
  return fromHalfDays(
    statutoryMinimumHalfDays({
      workingDaysPerWeek,
      birthDate: null,
      year: 2026,
      rules: vacationRulesFor('DE', '2026-01-01'),
    }),
  );
}

/** The default working weekdays of a worker: the first N weekdays, Monday to Friday for 5. */
export function defaultWorkingWeekdays(workingDaysPerWeek: number): Weekday[] {
  if (!Number.isInteger(workingDaysPerWeek) || workingDaysPerWeek < 1 || workingDaysPerWeek > 7) {
    throw new RangeError('workingDaysPerWeek must be an integer between 1 and 7');
  }
  return Array.from({ length: workingDaysPerWeek }, (_, i) => (i + 1) as Weekday);
}

interface CountInput {
  from: string;
  to: string;
  workingWeekdays: readonly Weekday[];
  holidays: ReadonlySet<string>;
  /** Certified sick dates inside the vacation. */
  excludedDates?: ReadonlySet<string>;
}

/**
 * The dates of a vacation that are deducted from the balance, ascending: working weekdays that
 * are neither public holidays nor excluded. Throws `RangeError` when `from` is after `to`.
 */
export function vacationDates(input: CountInput): string[] {
  const { from, to, workingWeekdays, holidays, excludedDates } = input;
  const length = daysBetween(from, to);
  if (length < 0) throw new RangeError('from must not be after to');
  const dates: string[] = [];
  for (let offset = 0; offset <= length; offset += 1) {
    const date = addDays(from, offset);
    if (!workingWeekdays.includes(isoWeekday(date))) continue;
    if (holidays.has(date)) continue;
    // BUrlG §9: certified sick days inside vacation are not counted.
    if (excludedDates?.has(date)) continue;
    dates.push(date);
  }
  return dates;
}

/** Number of whole vacation days of a range, see `vacationDates`. */
export function countVacationDays(input: CountInput): number {
  return vacationDates(input).length;
}

/** A contract's vacation terms over a validity range. */
export interface ContractPeriod {
  validFrom: string;
  validTo: string | null;
  vacationDaysPerYear: number;
  workingDaysPerWeek: number;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Adds calendar months; a day that does not exist in the target month moves to its last day. */
function addMonths(date: string, months: number): string {
  const [y, m, d] = parts(date);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const day = Math.min(d, daysInMonth(year, month));
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function contractOn(
  contracts: readonly ContractPeriod[],
  date: string,
): ContractPeriod | undefined {
  return contracts.find((c) => c.validFrom <= date && (c.validTo === null || c.validTo >= date));
}

/**
 * Rounds a sum of twelfths (half-days times months) to half-days: a fraction of a day of at least
 * 0.5 rounds up to a whole day (BUrlG §5(2)), a smaller one up to the next half-day.
 */
function roundTwelfths(twelfthsOfHalfDays: number, exactHalfRoundsUp = false): number {
  const halfDays = twelfthsOfHalfDays / 12;
  if (Number.isInteger(halfDays)) {
    // An exact half day is only kept for contractual days; BUrlG §5(2) rounds the statutory part up.
    return exactHalfRoundsUp && halfDays % 2 === 1 ? halfDays + 1 : halfDays;
  }
  const days = halfDays / 2;
  const fraction = days - Math.floor(days);
  return fraction > 0.5 ? 2 * Math.ceil(days) : 2 * Math.floor(days) + 1;
}

/**
 * Vacation entitlement of one calendar year in half-days. Contractual days are pro-rated by full
 * months of employment; the statutory minimum is kept in full where BUrlG §5 allows it.
 */
export function vacationEntitlement(input: {
  year: number;
  employmentStart: string;
  employmentEnd: string | null;
  contracts: readonly ContractPeriod[];
  birthDate: string | null;
  rules: VacationRuleSet;
}): {
  halfDays: number;
  statutoryHalfDays: number;
  contractualHalfDays: number;
  fullMonths: number;
  proRata: boolean;
} {
  const { year, employmentStart, employmentEnd, contracts, birthDate, rules } = input;
  const yearStart = `${String(year).padStart(4, '0')}-01-01`;
  const yearEnd = `${String(year).padStart(4, '0')}-12-31`;
  if (employmentStart > yearEnd || (employmentEnd !== null && employmentEnd < yearStart)) {
    return {
      halfDays: 0,
      statutoryHalfDays: 0,
      contractualHalfDays: 0,
      fullMonths: 0,
      proRata: false,
    };
  }
  const from = employmentStart > yearStart ? employmentStart : yearStart;
  const to = employmentEnd !== null && employmentEnd < yearEnd ? employmentEnd : yearEnd;
  const statutoryOf = (c: ContractPeriod): number =>
    statutoryMinimumHalfDays({
      workingDaysPerWeek: c.workingDaysPerWeek,
      birthDate,
      year,
      rules,
    });
  // A month without a covering contract falls back to the contract at the nearest employed day.
  const contractFor = (date: string): ContractPeriod | undefined =>
    contractOn(contracts, date) ?? contractOn(contracts, date < from ? from : to);

  let fullMonths = 0;
  let contractualTwelfths = 0;
  let statutoryTwelfths = 0;
  for (;;) {
    const periodStart = addMonths(from, fullMonths);
    const periodEnd = addDays(addMonths(from, fullMonths + 1), -1);
    if (periodEnd > to) break;
    fullMonths += 1;
    const contract = contractFor(periodStart);
    if (contract) {
      contractualTwelfths += toHalfDays(contract.vacationDaysPerYear);
      statutoryTwelfths += statutoryOf(contract);
    }
  }
  const contractualHalfDays = roundTwelfths(contractualTwelfths);
  const proRataStatutory = roundTwelfths(statutoryTwelfths, true);

  const waitingEnd = addDays(addMonths(employmentStart, rules.waitingPeriodMonths), -1);
  const leavesInYear = employmentEnd !== null && employmentEnd < yearEnd;
  // BUrlG §5(1)c: leaving in the second half after the waiting period keeps the full minimum.
  const secondHalfStart = `${String(year).padStart(4, '0')}-07-01`;
  const keepsFullMinimum = leavesInYear
    ? waitingEnd <= employmentEnd && employmentEnd >= secondHalfStart
    : waitingEnd <= yearEnd;
  let statutoryHalfDays = proRataStatutory;
  if (keepsFullMinimum) {
    let full = 0;
    for (let month = 0; month < 12; month += 1) {
      const contract = contractFor(addMonths(yearStart, month));
      if (contract) full += statutoryOf(contract);
    }
    statutoryHalfDays = roundTwelfths(full);
  }
  return {
    halfDays: Math.max(contractualHalfDays, statutoryHalfDays),
    statutoryHalfDays,
    contractualHalfDays,
    fullMonths,
    proRata: fullMonths < 12,
  };
}

/** One dated vacation day of a worker. */
export interface BalanceDay {
  date: string;
  status: 'approved' | 'requested';
}

/** Yearly vacation balance; all amounts are half-days. */
export interface VacationYearBalance {
  allowance: number;
  carriedOver: number;
  carryOverUsed: number;
  carryOverExpired: number;
  carryOverExpiresOn: string | null;
  adjustments: number;
  taken: number;
  planned: number;
  requested: number;
  remaining: number;
  carryForward: number;
}

function balanceAt(
  input: {
    year: number;
    allowanceHalfDays: number;
    carriedOverHalfDays: number;
    adjustmentHalfDays: number;
    expiresOn: string | null;
    days: readonly BalanceDay[];
  },
  asOf: string,
): VacationYearBalance {
  const prefix = `${String(input.year).padStart(4, '0')}-`;
  const byDate = new Map<string, BalanceDay['status']>();
  for (const day of input.days) {
    if (!day.date.startsWith(prefix)) continue;
    if (byDate.get(day.date) !== 'approved') byDate.set(day.date, day.status);
  }
  let taken = 0;
  let planned = 0;
  let requested = 0;
  let approvedBeforeDeadline = 0;
  for (const [date, status] of byDate) {
    if (status === 'requested') {
      requested += 2;
      continue;
    }
    if (date <= asOf) taken += 2;
    else planned += 2;
    if (input.expiresOn === null || date <= input.expiresOn) approvedBeforeDeadline += 2;
  }
  const carriedOver = Math.max(0, input.carriedOverHalfDays);
  const carryOverUsed = Math.min(carriedOver, approvedBeforeDeadline);
  const carryOverExpired =
    input.expiresOn !== null && asOf > input.expiresOn ? carriedOver - carryOverUsed : 0;
  const remaining =
    input.allowanceHalfDays +
    carriedOver -
    carryOverExpired +
    input.adjustmentHalfDays -
    taken -
    planned;
  return {
    allowance: input.allowanceHalfDays,
    carriedOver,
    carryOverUsed,
    carryOverExpired,
    carryOverExpiresOn: input.expiresOn,
    adjustments: input.adjustmentHalfDays,
    taken,
    planned,
    requested,
    remaining,
    carryForward: 0,
  };
}

/**
 * Balance of one vacation year as of a date. Carried-over days are used first by approved days up
 * to the deadline (`MM-DD` of the year, or a full date) and expire after it; `carryForward` is the
 * remaining balance at 31 December, never negative. Dates outside the year are ignored.
 */
export function vacationYearBalance(input: {
  year: number;
  allowanceHalfDays: number;
  carriedOverHalfDays: number;
  adjustmentHalfDays: number;
  carryOverUntil: string | null;
  days: readonly BalanceDay[];
  asOf: string;
}): VacationYearBalance {
  const { carryOverUntil, asOf, ...rest } = input;
  const expiresOn =
    carryOverUntil === null
      ? null
      : carryOverUntil.length === 5
        ? `${String(input.year).padStart(4, '0')}-${carryOverUntil}`
        : carryOverUntil;
  if (expiresOn !== null) parts(expiresOn);
  const base = { ...rest, expiresOn };
  const now = balanceAt(base, asOf);
  const atYearEnd = balanceAt(base, `${String(input.year).padStart(4, '0')}-12-31`);
  return { ...now, carryForward: Math.max(0, atYearEnd.remaining) };
}
