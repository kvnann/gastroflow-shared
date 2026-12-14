import { ageOn } from './age.js';
import type { BreakStep, LaborRuleSet } from './labor-rule-sets.js';
import { addDays, isoWeekday, isoWeekStart, minutesOfDay, shiftInterval } from './time.js';

/** Labor rule codes in report order: hard rules first, then soft warnings. */
export const laborRuleCodes = Object.freeze([
  'MAX_DAILY_MINUTES',
  'REST_PERIOD',
  'BREAK_TOO_SHORT',
  'OVERLAP',
  'MINOR_NIGHT',
  'MINOR_WEEKLY_MAX',
  'MINOR_MAX_DAYS',
  'WEEKLY_AVERAGE',
  'SUNDAYS_FREE',
] as const);
export type LaborRuleCode = (typeof laborRuleCodes)[number];

/** Codes that must block a shift; the remaining codes are warnings. */
export const hardLaborRuleCodes: readonly LaborRuleCode[] = Object.freeze([
  'MAX_DAILY_MINUTES',
  'REST_PERIOD',
  'BREAK_TOO_SHORT',
  'OVERLAP',
  'MINOR_NIGHT',
  'MINOR_WEEKLY_MAX',
  'MINOR_MAX_DAYS',
] as const);

/** A planned shift as the labor rules see it; `date` is the start date in the store's zone. */
export interface LaborShift {
  id: string;
  storeId: string;
  date: string;
  startTime: string;
  endTime: string;
  plannedBreakMinutes: number;
  timeZone: string;
  /** The store's rest period setting in minutes. */
  restMinutes: number;
}

/** One broken rule. Durations and times of day are minutes; day and Sunday counts are counts. */
export interface LaborViolation {
  code: LaborRuleCode;
  severity: 'hard' | 'soft';
  limit: number | null;
  actual: number | null;
  conflictingShiftId: string | null;
}

/** `others` are the same person's other shifts in any store of the business. */
export interface LaborContext {
  rules: LaborRuleSet;
  birthDate: string | null;
  others: readonly LaborShift[];
}

interface Entry {
  shift: LaborShift;
  start: number;
  end: number;
  span: number;
  work: number;
}

const minuteMs = 60_000;

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function toEntry(shift: LaborShift): Entry | null {
  const interval = shiftInterval(shift, shift.timeZone);
  if (!interval) return null;
  const { start, end, minutes } = interval;
  return {
    shift,
    start: start.getTime(),
    end: end.getTime(),
    span: minutes,
    work: Math.max(0, minutes - shift.plannedBreakMinutes),
  };
}

/** Entries sorted by start date so date ranges are found by binary search. */
class ShiftIndex {
  private readonly entries: Entry[];
  private readonly sundays = new Map<string, Set<string>>();
  private readonly byShift = new Map<LaborShift, Entry>();

  constructor(shifts: readonly LaborShift[]) {
    this.entries = shifts
      .flatMap((shift) => {
        const entry = toEntry(shift);
        if (!entry) return [];
        this.byShift.set(shift, entry);
        return [entry];
      })
      .sort((a, b) =>
        a.shift.date === b.shift.date
          ? a.start - b.start || compareIds(a.shift.id, b.shift.id)
          : compareIds(a.shift.date, b.shift.date),
      );
    for (const { shift } of this.entries) {
      if (isoWeekday(shift.date) !== 7) continue;
      const year = shift.date.slice(0, 4);
      let set = this.sundays.get(year);
      if (!set) this.sundays.set(year, (set = new Set()));
      set.add(shift.date);
    }
  }

  /** Entries whose start date lies in `[from, to]`. */
  range(from: string, to: string): Entry[] {
    let lo = 0;
    let hi = this.entries.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((this.entries[mid]?.shift.date ?? '') < from) lo = mid + 1;
      else hi = mid;
    }
    const result: Entry[] = [];
    for (let i = lo; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (!entry || entry.shift.date > to) break;
      result.push(entry);
    }
    return result;
  }

  entryOf(shift: LaborShift): Entry | null {
    return this.byShift.get(shift) ?? toEntry(shift);
  }

  sundaysWorked(year: string): number {
    return this.sundays.get(year)?.size ?? 0;
  }
}

/** Minimum break for the given working minutes (span minus break). */
export function requiredBreakMinutes(
  workMinutes: number,
  minor: boolean,
  rules: LaborRuleSet,
): number {
  const steps: readonly BreakStep[] = minor ? rules.minor.breaks : rules.adult.breaks;
  let required = 0;
  for (const step of steps) if (workMinutes > step.afterMinutes) required = step.minBreak;
  return required;
}

/** The smallest legal break step that makes a shift of the given span pass the break rule. */
export function suggestedBreakMinutes(
  spanMinutes: number,
  minor: boolean,
  rules: LaborRuleSet,
): number {
  const steps = minor ? rules.minor.breaks : rules.adult.breaks;
  const options = [0, ...steps.map((s) => s.minBreak)];
  for (const option of options) {
    if (requiredBreakMinutes(spanMinutes - option, minor, rules) <= option) return option;
  }
  return options[options.length - 1] ?? 0;
}

/**
 * The days of the person's other shifts a caller must load to check a shift on `date`: the ISO
 * week plus a day on either side (the year's Sundays are needed in addition).
 */
export function laborContextWindow(date: string): { from: string; to: string } {
  const weekStart = isoWeekStart(date);
  return { from: addDays(weekStart, -1), to: addDays(weekStart, 7) };
}

function violation(
  code: LaborRuleCode,
  limit: number | null,
  actual: number | null,
  conflictingShiftId: string | null = null,
): LaborViolation {
  return {
    code,
    severity: hardLaborRuleCodes.includes(code) ? 'hard' : 'soft',
    limit,
    actual,
    conflictingShiftId,
  };
}

function evaluate(
  candidate: Entry,
  index: ShiftIndex,
  rules: LaborRuleSet,
  birthDate: string | null,
): LaborViolation[] {
  const { shift } = candidate;
  // An unknown birth date counts as an adult.
  const age = birthDate === null ? rules.adultFromAge : ageOn(birthDate, shift.date);
  const minor = age < rules.adultFromAge;
  const found: LaborViolation[] = [];
  const isOther = (e: Entry): boolean => e.shift.id !== shift.id;

  // A shift belongs to its start date, so the daily maximum sums every shift starting that day.
  const sameDay = index.range(shift.date, shift.date).filter(isOther);
  const dailyWork = candidate.work + sameDay.reduce((sum, e) => sum + e.work, 0);
  const dailyLimit = minor ? rules.minor.maxDailyMinutes : rules.adult.maxDailyMinutes;
  if (dailyWork > dailyLimit) found.push(violation('MAX_DAILY_MINUTES', dailyLimit, dailyWork));

  const neighbours = index.range(addDays(shift.date, -1), addDays(shift.date, 1)).filter(isOther);

  // Shifts on one date form a split working day, so rest is only checked across dates.
  const restViolations: { gap: number; v: LaborViolation }[] = [];
  for (const other of neighbours) {
    if (other.shift.date === shift.date) continue;
    const gapMs =
      other.shift.date < shift.date ? candidate.start - other.end : other.start - candidate.end;
    if (gapMs < 0) continue;
    const gap = Math.round(gapMs / minuteMs);
    const configured = Math.max(
      rules.adult.restMinutes.min,
      shift.restMinutes,
      other.shift.restMinutes,
    );
    const limit = minor ? Math.max(rules.minor.restMinutes, configured) : configured;
    if (gap < limit)
      restViolations.push({ gap, v: violation('REST_PERIOD', limit, gap, other.shift.id) });
  }
  restViolations.sort(
    (a, b) =>
      a.gap - b.gap || compareIds(a.v.conflictingShiftId ?? '', b.v.conflictingShiftId ?? ''),
  );
  found.push(...restViolations.map((r) => r.v));

  const required = requiredBreakMinutes(candidate.work, minor, rules);
  if (shift.plannedBreakMinutes < required) {
    found.push(violation('BREAK_TOO_SHORT', required, shift.plannedBreakMinutes));
  }

  for (const other of neighbours) {
    if (candidate.start < other.end && other.start < candidate.end) {
      found.push(violation('OVERLAP', null, null, other.shift.id));
    }
  }

  if (minor) {
    const window = rules.minor.window;
    const startMinutes = minutesOfDay(shift.startTime);
    const endClock = minutesOfDay(shift.endTime);
    // A shift ending on the next date is always past the allowed window.
    const endMinutes = endClock <= startMinutes ? 1440 + endClock : endClock;
    const latest = age >= window.relaxedFromAge ? window.relaxedEndMinutes : window.endMinutes;
    if (startMinutes < window.startMinutes) {
      found.push(violation('MINOR_NIGHT', window.startMinutes, startMinutes));
    } else if (endMinutes > latest) {
      found.push(violation('MINOR_NIGHT', latest, endMinutes));
    }
  }

  const weekStart = isoWeekStart(shift.date);
  const week = index.range(weekStart, addDays(weekStart, 6)).filter(isOther);
  const weeklyWork = candidate.work + week.reduce((sum, e) => sum + e.work, 0);
  if (minor) {
    if (weeklyWork > rules.minor.maxWeeklyMinutes) {
      found.push(violation('MINOR_WEEKLY_MAX', rules.minor.maxWeeklyMinutes, weeklyWork));
    }
    const days = new Set([shift.date, ...week.map((e) => e.shift.date)]).size;
    if (days > rules.minor.maxDaysPerWeek) {
      found.push(violation('MINOR_MAX_DAYS', rules.minor.maxDaysPerWeek, days));
    }
  } else if (weeklyWork > rules.adult.softWeeklyMinutes) {
    found.push(violation('WEEKLY_AVERAGE', rules.adult.softWeeklyMinutes, weeklyWork));
  }

  if (isoWeekday(shift.date) === 7) {
    const year = shift.date.slice(0, 4);
    const total = sundaysInYear(Number(year));
    const free = total - index.sundaysWorked(year);
    if (free < rules.adult.freeSundaysPerYear) {
      found.push(violation('SUNDAYS_FREE', rules.adult.freeSundaysPerYear, free));
    }
  }

  return found;
}

function sundaysInYear(year: number): number {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const toFirstSunday = 7 - isoWeekday(`${String(year).padStart(4, '0')}-01-01`);
  return Math.floor(((leap ? 366 : 365) - 1 - toFirstSunday) / 7) + 1;
}

/**
 * Checks one planned shift against the person's other shifts and returns its violations, hard
 * rules first, then in `laborRuleCodes` order. An entry of `others` with the candidate's id is ignored.
 * Returns `null` when the candidate has no positive length (see `shiftInterval`); that is invalid
 * input, not a labor violation. Such shifts in `others` are skipped.
 */
export function checkShift(candidate: LaborShift, context: LaborContext): LaborViolation[] | null {
  const index = new ShiftIndex([
    candidate,
    ...context.others.filter((other) => other.id !== candidate.id),
  ]);
  const entry = index.entryOf(candidate);
  return entry ? evaluate(entry, index, context.rules, context.birthDate) : null;
}

/**
 * Checks every shift of one person against the rest; sorts once, so it scales to long plans.
 * Shifts without a positive length (see `shiftInterval`) map to `null`.
 */
export function checkMemberShifts(
  shifts: readonly LaborShift[],
  context: Omit<LaborContext, 'others'>,
): Map<string, LaborViolation[] | null> {
  const index = new ShiftIndex(shifts);
  const result = new Map<string, LaborViolation[] | null>();
  for (const shift of shifts) {
    const entry = index.entryOf(shift);
    result.set(shift.id, entry ? evaluate(entry, index, context.rules, context.birthDate) : null);
  }
  return result;
}
