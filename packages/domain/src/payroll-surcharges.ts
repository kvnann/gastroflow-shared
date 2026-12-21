import { isPublicHoliday } from './holidays.js';
import { payrollRulesFor, type PayrollRuleSet } from './payroll-rule-sets.js';
import { addDays, isoWeekday, localDateTime, minutesOfDay, toInstant } from './time.js';

const minuteMs = 60_000;

/** Surcharge kinds, in display order. */
export const surchargeKinds = ['night', 'sunday', 'holiday', 'special_day'] as const;

/** A surcharge kind. */
export type SurchargeKind = (typeof surchargeKinds)[number];

/**
 * A store's surcharge rule. Night windows may cross midnight (`endTime <= startTime`); day windows
 * end at `endTime`, or at midnight when `endTime` is `'00:00'`; `00:00`–`00:00` is the whole day.
 */
export interface SurchargeRuleInput {
  id: string;
  kind: SurchargeKind;
  basisPoints: number;
  startTime: string;
  endTime: string;
  monthDay: string | null;
  carryUntil: string | null;
  onlyIfStartedBeforeMidnight: boolean;
}

/**
 * Rounds `numerator / denominator` half up with integer arithmetic. Throws `RangeError` for
 * negative, non-integer or unsafe input.
 */
export function roundHalfUp(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || numerator < 0) {
    throw new RangeError(`Numerator must be a non-negative safe integer, got ${String(numerator)}`);
  }
  if (!Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new RangeError(`Denominator must be a positive safe integer, got ${String(denominator)}`);
  }
  const doubled = 2 * numerator + denominator;
  if (!Number.isSafeInteger(doubled)) throw new RangeError('Amount is too large');
  const step = 2 * denominator;
  return (doubled - (doubled % step)) / step;
}

/** The statutory surcharge rules of a country on a date (the §3b EStG tax-free maxima), in display order. */
export function surchargePresets(country: string, date: string): Omit<SurchargeRuleInput, 'id'>[] {
  return presetsOf(payrollRulesFor(country, date));
}

function presetsOf(set: PayrollRuleSet): Omit<SurchargeRuleInput, 'id'>[] {
  const day = (
    kind: SurchargeKind,
    basisPoints: number,
    startTime: string,
    monthDay: string | null,
  ): Omit<SurchargeRuleInput, 'id'> => ({
    kind,
    basisPoints,
    startTime,
    endTime: '00:00',
    monthDay,
    carryUntil: set.carryUntil,
    onlyIfStartedBeforeMidnight: false,
  });
  return [
    {
      kind: 'night',
      basisPoints: set.nightWindow.basisPoints,
      startTime: set.nightWindow.start,
      endTime: set.nightWindow.end,
      monthDay: null,
      carryUntil: null,
      onlyIfStartedBeforeMidnight: false,
    },
    {
      kind: 'night',
      basisPoints: set.nightCoreWindow.basisPoints,
      startTime: set.nightCoreWindow.start,
      endTime: set.nightCoreWindow.end,
      monthDay: null,
      carryUntil: null,
      // §3b(3) Nr. 1 EStG: 40 % only when the night work started before midnight
      onlyIfStartedBeforeMidnight: true,
    },
    day('sunday', set.sundayBasisPoints, '00:00', null),
    day('holiday', set.holidayBasisPoints, '00:00', null),
    ...set.specialDays.map((s) => day('special_day', s.basisPoints, s.from, s.monthDay)),
  ];
}

/** The component key of a surcharge, e.g. `surcharge:night:2500`. */
export function surchargeComponentKey(
  rule: Pick<SurchargeRuleInput, 'kind' | 'basisPoints'>,
): string {
  return `surcharge:${rule.kind}:${String(rule.basisPoints)}`;
}

/** A closed or open work entry with the numbers payroll needs (Phase 4 derivation output). */
export interface PaidTimeEntry {
  key: string;
  storeId: string;
  workDate: string;
  startAt: Date;
  endAt: Date | null;
  breaks: readonly { start: Date; end: Date }[];
  shifts: readonly { start: Date; end: Date }[];
  workedMinutes: number;
  plannedOverlapMinutes: number;
  unplannedMinutes: number;
  approvedUnplannedMinutes: number;
  pendingUnplannedMinutes: number;
  flags: readonly string[];
}

type Span = [number, number];

function mergeSpans(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const out: Span[] = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else out.push([span[0], span[1]]);
  }
  return out;
}

/**
 * The clock-time intervals of an entry that are paid: worked time (start to end minus pauses)
 * inside the linked shifts, in time order, up to the plan overlap; then worked time outside the
 * shifts, earliest first, up to the approved unplanned minutes. Open entries pay nothing.
 */
export function paidIntervals(entry: PaidTimeEntry): { start: Date; end: Date }[] {
  if (entry.endAt === null) return [];
  const startMs = entry.startAt.getTime();
  const endMs = entry.endAt.getTime();
  let worked: Span[] = endMs > startMs ? [[startMs, endMs]] : [];
  for (const pause of mergeSpans(
    entry.breaks.map((b): Span => [b.start.getTime(), b.end.getTime()]),
  )) {
    worked = worked.flatMap(([a, b]): Span[] => {
      if (pause[1] <= a || pause[0] >= b) return [[a, b]];
      const parts: Span[] = [];
      if (pause[0] > a) parts.push([a, pause[0]]);
      if (pause[1] < b) parts.push([pause[1], b]);
      return parts;
    });
  }
  const shifts = mergeSpans(entry.shifts.map((s): Span => [s.start.getTime(), s.end.getTime()]));
  let planned = entry.plannedOverlapMinutes * minuteMs;
  let unplanned = entry.approvedUnplannedMinutes * minuteMs;
  const result: { start: Date; end: Date }[] = [];
  for (const [a, b] of worked) {
    const cuts = new Set<number>([a, b]);
    for (const [from, to] of shifts) {
      if (from > a && from < b) cuts.add(from);
      if (to > a && to < b) cuts.add(to);
    }
    const points = [...cuts].sort((x, y) => x - y);
    for (let i = 0; i + 1 < points.length; i += 1) {
      const from = points[i] ?? 0;
      const to = points[i + 1] ?? 0;
      const inside = shifts.some(([s, e]) => s <= from && to <= e);
      const take = Math.min(to - from, inside ? planned : unplanned);
      if (take <= 0) continue;
      if (inside) planned -= take;
      else unplanned -= take;
      result.push({ start: new Date(from), end: new Date(from + take) });
    }
  }
  return result;
}

/** Milliseconds of paid work per surcharge component and tax-free rate. */
export interface SurchargeShare {
  componentKey: string;
  kind: SurchargeKind;
  basisPoints: number;
  /** Tax-free part: the lower of the rule's rate and the legal maximum of the minute. */
  taxFreeBasisPoints: number;
  ms: number;
}

function inNightWindow(t: number, rule: SurchargeRuleInput): boolean {
  const s = minutesOfDay(rule.startTime);
  const e = minutesOfDay(rule.endTime);
  return e <= s ? t >= s || t < e : t >= s && t < e;
}

function inDayWindow(t: number, rule: SurchargeRuleInput): boolean {
  const s = minutesOfDay(rule.startTime);
  const e = minutesOfDay(rule.endTime) || 1440;
  return t >= s && t < e;
}

/**
 * Splits paid intervals at local midnights and rule-window edges and sums the milliseconds per
 * surcharge. Per piece the best rule of the night group and the best rule of the day group
 * (Sunday, holiday, special day) apply and add up. Sorted by component key, then tax-free rate.
 */
export function surchargeShares(
  entry: PaidTimeEntry,
  intervals: readonly { start: Date; end: Date }[],
  rules: readonly SurchargeRuleInput[],
  context: { timeZone: string; region: string; ruleSet: PayrollRuleSet },
): SurchargeShare[] {
  const first = intervals[0];
  const last = intervals[intervals.length - 1];
  if (rules.length === 0 || !first || !last) return [];
  const { timeZone, region, ruleSet } = context;
  const legal = presetsOf(ruleSet).map((r, i) => ({ ...r, id: `legal${String(i)}` }));
  const startDate = localDateTime(entry.startAt, timeZone).date;

  const times = new Set(['00:00']);
  for (const r of [...rules, ...legal]) {
    times.add(r.startTime);
    times.add(r.endTime);
    if (r.carryUntil) times.add(r.carryUntil);
  }
  const boundaries: number[] = [];
  const lastDate = localDateTime(last.end, timeZone).date;
  for (
    let date = addDays(localDateTime(first.start, timeZone).date, -1);
    date <= addDays(lastDate, 1);
    date = addDays(date, 1)
  ) {
    for (const time of times) boundaries.push(toInstant(date, time, timeZone).getTime());
  }
  boundaries.sort((a, b) => a - b);

  const holidays = new Map<string, boolean>();
  const isHoliday = (date: string): boolean => {
    let value = holidays.get(date);
    if (value === undefined) {
      value = isPublicHoliday(region, date);
      holidays.set(date, value);
    }
    return value;
  };
  const appliesOn = (rule: SurchargeRuleInput, date: string): boolean =>
    rule.kind === 'sunday'
      ? isoWeekday(date) === 7
      : rule.kind === 'holiday'
        ? isHoliday(date)
        : rule.monthDay === date.slice(5);

  const group = (
    set: readonly SurchargeRuleInput[],
    date: string,
    t: number,
  ): { night: SurchargeRuleInput | null; day: SurchargeRuleInput | null } => {
    const nightSet = set.filter((r) => r.kind === 'night');
    const daySet = set.filter((r) => r.kind !== 'night');
    return { night: pick(nightSet, date, t), day: pick(daySet, date, t) };
  };
  function pick(
    set: readonly SurchargeRuleInput[],
    date: string,
    t: number,
  ): SurchargeRuleInput | null {
    const found: SurchargeRuleInput[] = [];
    for (const rule of set) {
      if (rule.kind === 'night') {
        // §3b(3) Nr. 1 EStG: 40 % only when the night work started before midnight
        if (inNightWindow(t, rule) && (!rule.onlyIfStartedBeforeMidnight || startDate < date)) {
          found.push(rule);
        }
      } else if (appliesOn(rule, date) && inDayWindow(t, rule)) {
        found.push(rule);
      } else if (
        // §3b(3) Nr. 2 EStG: Sunday and holiday rates continue until 04:00 the next day
        rule.carryUntil !== null &&
        startDate < date &&
        t < minutesOfDay(rule.carryUntil) &&
        appliesOn(rule, addDays(date, -1))
      ) {
        found.push(rule);
      }
    }
    // a Sunday that is also a holiday pays the holiday rate only
    const pool = found.some((r) => r.kind === 'holiday')
      ? found.filter((r) => r.kind !== 'sunday')
      : found;
    let top: SurchargeRuleInput | null = null;
    for (const r of pool) if (top === null || r.basisPoints > top.basisPoints) top = r;
    return top;
  }

  const sums = new Map<string, SurchargeShare>();
  for (const interval of intervals) {
    const a = interval.start.getTime();
    const b = interval.end.getTime();
    const cuts = [a, ...boundaries.filter((x) => x > a && x < b), b];
    for (let i = 0; i + 1 < cuts.length; i += 1) {
      const from = cuts[i] ?? 0;
      const to = cuts[i + 1] ?? 0;
      const local = localDateTime(new Date(from), timeZone);
      const t = minutesOfDay(local.time);
      const applied = group(rules, local.date, t);
      const cap = group(legal, local.date, t);
      for (const slot of ['night', 'day'] as const) {
        const rule = applied[slot];
        if (!rule) continue;
        const taxFree = Math.min(rule.basisPoints, cap[slot]?.basisPoints ?? 0);
        const componentKey = surchargeComponentKey(rule);
        const mapKey = `${componentKey}|${String(taxFree)}`;
        const share = sums.get(mapKey) ?? {
          componentKey,
          kind: rule.kind,
          basisPoints: rule.basisPoints,
          taxFreeBasisPoints: taxFree,
          ms: 0,
        };
        share.ms += to - from;
        sums.set(mapKey, share);
      }
    }
  }
  return [...sums.values()].sort(
    (x, y) =>
      (x.componentKey < y.componentKey ? -1 : x.componentKey > y.componentKey ? 1 : 0) ||
      x.taxFreeBasisPoints - y.taxFreeBasisPoints,
  );
}
