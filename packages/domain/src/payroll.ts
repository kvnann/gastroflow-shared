import { ageOn } from './age.js';
import { publicHolidaysBetween } from './holidays.js';
import { payrollRulesFor } from './payroll-rule-sets.js';
import {
  paidIntervals,
  roundHalfUp,
  surchargeKinds,
  surchargeShares,
  type PaidTimeEntry,
  type SurchargeKind,
  type SurchargeRuleInput,
} from './payroll-surcharges.js';
import { monthRange } from './time-tracking.js';
import { addDays, canonicalTimeZone, daysBetween, isoWeekday, localDateTime } from './time.js';
import { defaultWorkingWeekdays, vacationDates, type Weekday } from './vacation.js';

/** Pay components in export order. */
export const payComponents = [
  'base',
  'salary',
  'extra_hours',
  'vacation_credit',
  'sick_credit',
  'holiday_credit',
  'other_paid_credit',
  'surcharge',
] as const;

/** A pay component. */
export type PayComponent = (typeof payComponents)[number];

/** Payroll warning codes in display order. */
export const payrollWarningCodes = [
  'UNPLANNED_PENDING',
  'OPEN_ENTRY',
  'MISSING_BREAK',
  'ENTRY_AFTER_LOCK',
  'NO_CONTRACT',
  'BELOW_MINIMUM_WAGE',
  'MINIJOB_CAP_EXCEEDED',
  'CONTRACT_HOURS_NOT_MET',
  'SICK_PAY_LIMIT_REACHED',
  'SICK_IN_WAITING_PERIOD',
  'WORKED_DURING_ABSENCE',
  'VACATION_DAYS_ADJUSTED',
  'NO_SURCHARGE_BASE',
  'OTHER_STORE_MONTH_OPEN',
] as const;

/** A payroll warning code. */
export type PayrollWarningCode = (typeof payrollWarningCodes)[number];

/** Kinds of paid time off that are credited without work. */
export const creditKinds = ['vacation', 'sick', 'holiday', 'other_paid'] as const;

/** A credit kind. */
export type CreditKind = (typeof creditKinds)[number];

/** A contract as payroll needs it. */
export interface PayrollContractInput {
  id: string;
  type: 'full_time' | 'part_time' | 'minijob' | 'werkstudent' | 'apprentice' | 'other';
  validFrom: string;
  validTo: string | null;
  weeklyMinutes: number;
  workingDaysPerWeek: number;
  workingWeekdays: readonly Weekday[] | null;
  payType: 'hourly' | 'fixed' | 'fixed_plus_hourly';
  hourlyRateCents: number | null;
  monthlySalaryCents: number | null;
  extraHourlyRateCents: number | null;
  extraHoursEnabled: boolean;
}

/** An approved absence; unpaid absences are not passed. */
export interface PayrollAbsenceInput {
  id: string;
  storeId: string;
  type: 'vacation' | 'sick' | 'other';
  paid: boolean;
  startDate: string;
  endDate: string;
  vacationHalfDays: number | null;
}

/** A published shift assigned to the member. */
export interface PayrollShiftInput {
  id: string;
  storeId: string;
  date: string;
  start: Date;
  end: Date;
  plannedBreakMinutes: number;
}

/** One member with everything payroll needs for the month. */
export interface PayrollMemberInput {
  memberId: string;
  birthDate: string | null;
  /** First day of the member's continuous contracts (EFZG waiting period). */
  employmentStart: string | null;
  storeIds: readonly string[];
  contracts: readonly PayrollContractInput[];
  rateOverrides: readonly { storeId: string; validFrom: string; hourlyRateCents: number | null }[];
  entries: readonly PaidTimeEntry[];
  absences: readonly PayrollAbsenceInput[];
  shifts: readonly PayrollShiftInput[];
}

/** A store with its zone, region and surcharge rules. */
export interface PayrollStoreInput {
  id: string;
  region: string;
  timeZone: string;
  monthLocked: boolean;
  surchargeRules: readonly SurchargeRuleInput[];
}

/** Input of one business month. */
export interface PayrollInput {
  country: string;
  month: string;
  minimumWageCents: number;
  minijobCapCents: number;
  stores: readonly PayrollStoreInput[];
  members: readonly PayrollMemberInput[];
}

/** One pay item: one component at one rate. */
export interface PayrollItem {
  component: PayComponent;
  componentKey: string;
  minutes: number | null;
  rateCents: number | null;
  basisPoints: number | null;
  /**
   * Integer cents, rounded half up once per item: `minutes × rate` / 60 (surcharges:
   * `minutes × rate × basisPoints` / 600 000). Line and member totals are sums of items.
   */
  amountCents: number;
  taxFreeCents: number | null;
  contractId: string | null;
}

/** A warning with optional details (never amounts of other stores). */
export interface PayrollWarning {
  code: PayrollWarningCode;
  details: Record<string, number | string | string[]> | null;
}

/** One credited day. */
export interface PayrollCredit {
  kind: CreditKind;
  date: string;
  minutes: number;
  source: 'shift' | 'average';
  absenceId: string | null;
}

/** One worker in one store. */
export interface PayrollLine {
  memberId: string;
  storeId: string;
  home: boolean;
  employmentType: PayrollContractInput['type'] | null;
  payType: PayrollContractInput['payType'] | null;
  plannedMinutes: number;
  workedMinutes: number;
  paidMinutes: number;
  plannedPaidMinutes: number;
  approvedUnplannedMinutes: number;
  pendingUnplannedMinutes: number;
  surchargeMinutes: Record<SurchargeKind, number>;
  creditMinutes: Record<CreditKind, number>;
  credits: PayrollCredit[];
  /** Business-wide figures, only on the home line. */
  targetMinutes: number | null;
  countedMinutes: number | null;
  differenceMinutes: number | null;
  items: PayrollItem[];
  grossCents: number;
  taxFreeCents: number;
  warnings: PayrollWarning[];
}

/** One worker across all stores. */
export interface PayrollMemberSummary {
  memberId: string;
  homeStoreId: string;
  grossCents: number;
  paidMinutes: number;
  creditMinutes: number;
  targetMinutes: number | null;
  countedMinutes: number;
  differenceMinutes: number | null;
  storeGross: { storeId: string; grossCents: number }[];
  warnings: PayrollWarning[];
}

/** Result of `calculatePayroll`. */
export interface PayrollResult {
  lines: PayrollLine[];
  members: PayrollMemberSummary[];
}

type Details = NonNullable<PayrollWarning['details']>;

interface ItemDraft extends PayrollItem {
  kind: SurchargeKind | null;
  order: string;
}

interface StoreAcc {
  storeId: string;
  items: ItemDraft[];
  planned: number;
  worked: number;
  plannedPaid: number;
  approved: number;
  pending: number;
  credits: PayrollCredit[];
  openDates: Set<string>;
  missingBreakDates: Set<string>;
  afterLockDates: Set<string>;
  noContractDates: Set<string>;
  workedInAbsence: Set<string>;
  waitingDates: Set<string>;
  adjusted: Set<string>;
  sickLimit: string | null;
  lowestRate: number | null;
  noSurchargeBase: boolean;
}

const monthDaysOf = (from: string, to: string): string[] =>
  Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));

function validateContract(c: PayrollContractInput): void {
  const fail = (message: string): never => {
    throw new RangeError(`Contract ${c.id}: ${message}`);
  };
  if (!Number.isInteger(c.weeklyMinutes) || c.weeklyMinutes < 0 || c.weeklyMinutes > 10_080) {
    fail('weeklyMinutes out of range');
  }
  if (
    !Number.isInteger(c.workingDaysPerWeek) ||
    c.workingDaysPerWeek < 1 ||
    c.workingDaysPerWeek > 7
  ) {
    fail('workingDaysPerWeek out of range');
  }
  const rateOk = (v: number | null): boolean =>
    v === null || (Number.isInteger(v) && v >= 0 && v <= 1_000_000);
  if (!rateOk(c.hourlyRateCents) || !rateOk(c.extraHourlyRateCents)) fail('rate out of range');
  const salary = c.monthlySalaryCents;
  if (salary !== null && (!Number.isInteger(salary) || salary < 0 || salary > 1_000_000_000)) {
    fail('salary out of range');
  }
  if (c.payType === 'hourly' && c.hourlyRateCents === null) fail('hourly contract without rate');
  if (c.payType !== 'hourly' && salary === null) fail('salary contract without salary');
}

/**
 * Calculates gross payroll of one business month per worker and store. Every amount is integer
 * cents, rounded half up once per item; line gross is the sum of its items and member totals are
 * sums of lines. Deterministic. Throws `RangeError` for a malformed month, an unknown region or
 * zone, a contract outside the schema limits or an amount that would not be a safe integer.
 */
export function calculatePayroll(input: PayrollInput): PayrollResult {
  const { from, to } = monthRange(input.month);
  const dayList = monthDaysOf(from, to);
  const daysInMonth = dayList.length;
  const rules = payrollRulesFor(input.country, from);
  const stores = new Map<string, PayrollStoreInput>();
  const holidaySets = new Map<string, Set<string>>();
  for (const store of input.stores) {
    canonicalTimeZone(store.timeZone);
    holidaySets.set(
      store.id,
      new Set(publicHolidaysBetween(store.region, from, to).map((h) => h.date)),
    );
    for (const rule of store.surchargeRules) {
      if (!(surchargeKinds as readonly string[]).includes(rule.kind)) {
        throw new RangeError(`Surcharge rule ${rule.id}: unknown kind "${rule.kind}"`);
      }
      if (
        !Number.isInteger(rule.basisPoints) ||
        rule.basisPoints < 1 ||
        rule.basisPoints > 30_000
      ) {
        throw new RangeError(`Surcharge rule ${rule.id}: basis points out of range`);
      }
    }
    stores.set(store.id, store);
  }
  const storeOf = (id: string): PayrollStoreInput => {
    const store = stores.get(id);
    if (!store) throw new RangeError(`Unknown store "${id}"`);
    return store;
  };

  const lines: PayrollLine[] = [];
  const summaries: PayrollMemberSummary[] = [];
  for (const member of [...input.members].sort((a, b) => cmp(a.memberId, b.memberId))) {
    const result = calculateMember(member);
    if (!result) continue;
    lines.push(...result.lines);
    summaries.push(result.summary);
  }
  lines.sort((a, b) => cmp(a.storeId, b.storeId) || cmp(a.memberId, b.memberId));
  return { lines, members: summaries };

  function calculateMember(
    member: PayrollMemberInput,
  ): { lines: PayrollLine[]; summary: PayrollMemberSummary } | null {
    for (const c of member.contracts) validateContract(c);
    for (const o of member.rateOverrides) {
      const rate = o.hourlyRateCents;
      if (rate !== null && (!Number.isInteger(rate) || rate < 0 || rate > 1_000_000)) {
        throw new RangeError(`Rate override of member ${member.memberId}: rate out of range`);
      }
    }
    for (const e of member.entries) {
      for (const [name, v] of [
        ['workedMinutes', e.workedMinutes],
        ['plannedOverlapMinutes', e.plannedOverlapMinutes],
        ['approvedUnplannedMinutes', e.approvedUnplannedMinutes],
        ['pendingUnplannedMinutes', e.pendingUnplannedMinutes],
      ] as const) {
        if (!Number.isSafeInteger(v) || v < 0) {
          throw new RangeError(`Entry ${e.key}: ${name} must be a non-negative integer`);
        }
      }
    }
    const contractOn = (date: string): PayrollContractInput | undefined =>
      [...member.contracts]
        .filter((c) => c.validFrom <= date && (c.validTo === null || c.validTo >= date))
        .sort((a, b) => cmp(b.validFrom, a.validFrom))[0];
    const weekdaysOf = (c: PayrollContractInput): readonly Weekday[] =>
      c.workingWeekdays ?? defaultWorkingWeekdays(c.workingDaysPerWeek);
    const dailyAverage = (c: PayrollContractInput): number =>
      roundHalfUp(c.weeklyMinutes, c.workingDaysPerWeek);

    // contract per day of the month → days per contract
    const segmentDays = new Map<string, number>(); // contract id → days in the month
    const contractById = new Map<string, PayrollContractInput>();
    for (const date of dayList) {
      const c = contractOn(date);
      if (!c) continue;
      contractById.set(c.id, c);
      segmentDays.set(c.id, (segmentDays.get(c.id) ?? 0) + 1);
    }
    const segments = [...segmentDays.entries()]
      .flatMap(([id, days]) => {
        const contract = contractById.get(id);
        return contract ? [{ contract, days }] : [];
      })
      .sort((a, b) => cmp(a.contract.validFrom, b.contract.validFrom));

    const entries = member.entries.filter((e) => e.workDate >= from && e.workDate <= to);
    if (segments.length === 0 && entries.length === 0) return null;

    const accs = new Map<string, StoreAcc>();
    const acc = (storeId: string): StoreAcc => {
      storeOf(storeId);
      let a = accs.get(storeId);
      if (!a) {
        a = {
          storeId,
          items: [],
          planned: 0,
          worked: 0,
          plannedPaid: 0,
          approved: 0,
          pending: 0,
          credits: [],
          openDates: new Set(),
          missingBreakDates: new Set(),
          afterLockDates: new Set(),
          noContractDates: new Set(),
          workedInAbsence: new Set(),
          waitingDates: new Set(),
          adjusted: new Set(),
          sickLimit: null,
          lowestRate: null,
          noSurchargeBase: false,
        };
        accs.set(storeId, a);
      }
      return a;
    };
    for (const id of member.storeIds) if (stores.has(id)) acc(id);
    for (const e of entries) acc(e.storeId);
    const shifts = member.shifts.filter((s) => s.date >= from && s.date <= to);
    for (const s of shifts) {
      const a = acc(s.storeId);
      a.planned +=
        Math.round((s.end.getTime() - s.start.getTime()) / 60_000) - s.plannedBreakMinutes;
    }
    for (const a of member.absences) {
      if (a.type === 'other' && !a.paid) continue;
      if (a.endDate >= from && a.startDate <= to) acc(a.storeId);
    }

    const exemptFromMinimumWage = (c: PayrollContractInput): boolean =>
      c.type === 'apprentice' ||
      (member.birthDate !== null && ageOn(member.birthDate, from) < rules.minimumWageMinAge);
    const rateOf = (storeId: string, c: PayrollContractInput, date: string): number | null => {
      if (c.payType !== 'hourly') return null;
      const override = member.rateOverrides
        .filter((o) => o.storeId === storeId && o.validFrom <= date)
        .sort((x, y) => cmp(y.validFrom, x.validFrom))[0];
      return override?.hourlyRateCents ?? c.hourlyRateCents;
    };
    const surchargeBase = (
      storeId: string,
      c: PayrollContractInput,
      date: string,
    ): number | null => {
      if (c.payType === 'hourly') return rateOf(storeId, c, date);
      if (c.weeklyMinutes === 0 || c.monthlySalaryCents === null) return null;
      const base = roundHalfUp(c.monthlySalaryCents * 180, c.weeklyMinutes * 13);
      if (base > 1_000_000)
        throw new RangeError(`Contract ${c.id}: derived hourly base out of range`);
      return base;
    };

    // ---- paid work ----
    const baseGroups = new Map<
      string,
      { storeId: string; c: PayrollContractInput; rate: number; minutes: number }
    >();
    const surchargeGroups = new Map<
      string,
      {
        storeId: string;
        c: PayrollContractInput;
        rate: number | null;
        kind: SurchargeKind;
        key: string;
        bp: number;
        taxFreeBp: number;
        ms: number;
      }
    >();
    const paidByDate = new Map<string, number>();
    for (const e of [...entries].sort((x, y) => cmp(x.key, y.key))) {
      const a = acc(e.storeId);
      a.worked += e.workedMinutes;
      a.pending += e.pendingUnplannedMinutes;
      if (e.flags.includes('missing_break')) a.missingBreakDates.add(e.workDate);
      if (e.flags.includes('after_lock')) a.afterLockDates.add(e.workDate);
      if (e.endAt === null) {
        a.openDates.add(e.workDate);
        continue;
      }
      const paid = e.plannedOverlapMinutes + e.approvedUnplannedMinutes;
      a.plannedPaid += e.plannedOverlapMinutes;
      a.approved += e.approvedUnplannedMinutes;
      if (paid <= 0) continue;
      paidByDate.set(e.workDate, (paidByDate.get(e.workDate) ?? 0) + paid);
      const c = contractOn(e.workDate);
      if (!c) {
        a.noContractDates.add(e.workDate);
        continue;
      }
      const rate = rateOf(e.storeId, c, e.workDate);
      if (rate !== null) {
        const key = `${e.storeId}|${String(rate)}|${c.id}`;
        const group = baseGroups.get(key) ?? { storeId: e.storeId, c, rate, minutes: 0 };
        group.minutes += paid;
        baseGroups.set(key, group);
        if (rate < input.minimumWageCents && !exemptFromMinimumWage(c)) {
          a.lowestRate = a.lowestRate === null ? rate : Math.min(a.lowestRate, rate);
        }
      }
      const store = storeOf(e.storeId);
      const base = surchargeBase(e.storeId, c, e.workDate);
      const shares = surchargeShares(e, paidIntervals(e), store.surchargeRules, {
        timeZone: store.timeZone,
        region: store.region,
        ruleSet: rules,
      });
      for (const share of shares) {
        if (base === null) a.noSurchargeBase = true;
        const key = `${e.storeId}|${share.componentKey}|${String(base)}|${String(share.taxFreeBasisPoints)}`;
        const group = surchargeGroups.get(key) ?? {
          storeId: e.storeId,
          c,
          rate: base,
          kind: share.kind,
          key: share.componentKey,
          bp: share.basisPoints,
          taxFreeBp: share.taxFreeBasisPoints,
          ms: 0,
        };
        group.ms += share.ms;
        surchargeGroups.set(key, group);
      }
    }
    // local dates on which paid clock time lies (a night shift also covers the next day)
    const clockDates = new Set<string>();
    for (const e of entries) {
      const zone = storeOf(e.storeId).timeZone;
      for (const iv of paidIntervals(e)) {
        const first = localDateTime(iv.start, zone).date;
        const last = localDateTime(new Date(iv.end.getTime() - 1), zone).date;
        for (let d = first; d <= last; d = addDays(d, 1)) clockDates.add(d);
      }
    }
    for (const g of baseGroups.values()) {
      acc(g.storeId).items.push({
        component: 'base',
        componentKey: 'base',
        minutes: g.minutes,
        rateCents: g.rate,
        basisPoints: null,
        amountCents: roundHalfUp(g.minutes * g.rate, 60),
        taxFreeCents: null,
        contractId: g.c.id,
        kind: null,
        order: g.c.validFrom,
      });
    }
    for (const g of surchargeGroups.values()) {
      const minutes = roundHalfUp(g.ms, 60_000);
      acc(g.storeId).items.push({
        component: 'surcharge',
        componentKey: g.key,
        minutes,
        rateCents: g.rate,
        basisPoints: g.bp,
        amountCents: g.rate === null ? 0 : roundHalfUp(minutes * g.rate * g.bp, 600_000),
        taxFreeCents:
          g.rate === null
            ? 0
            : roundHalfUp(
                minutes * Math.min(g.rate, rules.surchargeBaseCapCents) * g.taxFreeBp,
                600_000,
              ),
        contractId: g.c.id,
        kind: g.kind,
        order: g.c.validFrom,
      });
    }

    // ---- home store ----
    const paidByStore = new Map<string, number>();
    for (const e of entries) {
      if (e.endAt === null) continue;
      paidByStore.set(
        e.storeId,
        (paidByStore.get(e.storeId) ?? 0) + e.plannedOverlapMinutes + e.approvedUnplannedMinutes,
      );
    }
    const storeIdsSorted = [...accs.keys()].sort(cmp);
    // most paid minutes; ties and zero go to the member's store with the smallest id
    let homeId = storeIdsSorted.find((id) => member.storeIds.includes(id)) ?? storeIdsSorted[0];
    let most = 0;
    for (const id of storeIdsSorted) {
      const paid = paidByStore.get(id) ?? 0;
      if (paid > most) {
        most = paid;
        homeId = id;
      }
    }
    if (homeId === undefined) return null;
    const home = acc(homeId);
    const homeHolidays = holidaySets.get(homeId) ?? new Set<string>();
    const homeRegion = storeOf(homeId).region;

    // ---- credits ----
    const credited = new Map<string, CreditKind>();
    const creditGroups = new Map<
      string,
      {
        storeId: string;
        c: PayrollContractInput;
        component: PayComponent;
        rate: number | null;
        minutes: number;
      }
    >();
    const sickDates = new Set<string>();
    for (const a of member.absences) {
      if (a.type !== 'sick') continue;
      for (let d = a.startDate; d <= a.endDate; d = addDays(d, 1)) sickDates.add(d);
    }
    const sickWithinLimit = new Map<string, boolean>();
    const credit = (
      kind: CreditKind,
      date: string,
      storeId: string,
      absenceId: string | null,
      c: PayrollContractInput,
    ): void => {
      let minutes: number;
      let source: PayrollCredit['source'] = 'average';
      const planned =
        kind === 'holiday' ? [] : shifts.filter((s) => s.storeId === storeId && s.date === date);
      if (planned.length > 0) {
        minutes = planned.reduce(
          (sum, s) =>
            sum +
            Math.round((s.end.getTime() - s.start.getTime()) / 60_000) -
            s.plannedBreakMinutes,
          0,
        );
        source = 'shift';
      } else {
        minutes = dailyAverage(c);
      }
      if (minutes <= 0) return;
      credited.set(`${kind}|${date}`, kind);
      const a = acc(storeId);
      a.credits.push({ kind, date, minutes, source, absenceId });
      const component: PayComponent =
        kind === 'other_paid' ? 'other_paid_credit' : (`${kind}_credit` as PayComponent);
      const rate = rateOf(storeId, c, date);
      const key = `${storeId}|${component}|${String(rate)}|${c.id}`;
      const group = creditGroups.get(key) ?? { storeId, c, component, rate, minutes: 0 };
      group.minutes += minutes;
      creditGroups.set(key, group);
    };

    const absenceList = [...member.absences].sort(
      (x, y) => cmp(x.startDate, y.startDate) || cmp(x.id, y.id),
    );
    // sick first so that vacation and holidays see the sick state
    for (const a of absenceList.filter((x) => x.type === 'sick')) {
      // one region (the home store's) decides holidays, so no date is credited twice
      const holidays = new Set(
        publicHolidaysBetween(homeRegion, a.startDate, a.endDate).map((h) => h.date),
      );
      const lastPaid = addDays(a.startDate, rules.sickPayDays - 1);
      for (
        let d = a.startDate < from ? from : a.startDate;
        d <= a.endDate && d <= to;
        d = addDays(d, 1)
      ) {
        // EFZG §3(1): sick pay for up to six weeks
        const within = d <= lastPaid;
        sickWithinLimit.set(d, within);
        const c = contractOn(d);
        if (!c || !weekdaysOf(c).includes(isoWeekday(d)) || holidays.has(d)) continue;
        if (!within) {
          const store = acc(a.storeId);
          store.sickLimit =
            store.sickLimit === null || lastPaid < store.sickLimit ? lastPaid : store.sickLimit;
          continue;
        }
        if (credited.has(`sick|${d}`)) continue;
        credit('sick', d, a.storeId, a.id, c);
        // EFZG §3(3): no sick pay claim in the first four weeks of employment
        if (
          member.employmentStart !== null &&
          d < addDays(member.employmentStart, rules.sickWaitingDays)
        ) {
          acc(a.storeId).waitingDates.add(d);
        }
      }
    }
    for (const a of absenceList.filter((x) => x.type !== 'sick')) {
      if (a.type === 'other' && !a.paid) continue;
      const kind: CreditKind = a.type === 'vacation' ? 'vacation' : 'other_paid';
      const wholeHolidays = new Set(
        publicHolidaysBetween(homeRegion, a.startDate, a.endDate).map((h) => h.date),
      );
      const clipFrom = a.startDate < from ? from : a.startDate;
      const clipTo = a.endDate > to ? to : a.endDate;
      const forContract = (c: PayrollContractInput, f: string, t: string): string[] =>
        f > t
          ? []
          : vacationDates({
              from: f,
              to: t,
              workingWeekdays: weekdaysOf(c),
              holidays: wholeHolidays,
              // BUrlG §9: certified sick days do not count as vacation
              excludedDates: sickDates,
            });
      for (const c of [...contractById.values()].sort((x, y) => cmp(x.validFrom, y.validFrom))) {
        const f = clipFrom > c.validFrom ? clipFrom : c.validFrom;
        const t = c.validTo !== null && c.validTo < clipTo ? c.validTo : clipTo;
        for (const d of forContract(c, f, t)) {
          if (contractOn(d)?.id !== c.id || credited.has(`sick|${d}`)) continue;
          credit(kind, d, a.storeId, a.id, c);
        }
      }
      if (a.type === 'vacation' && a.vacationHalfDays !== null) {
        const first = contractOn(a.startDate) ?? contractById.get([...segmentDays.keys()][0] ?? '');
        if (first) {
          const counted = forContract(first, a.startDate, a.endDate).length;
          if (a.vacationHalfDays !== 2 * counted) acc(a.storeId).adjusted.add(a.id);
        }
      }
    }
    // EFZG §2: public holidays on contracted weekdays are paid without work
    for (const date of dayList) {
      if (!homeHolidays.has(date)) continue;
      const c = contractOn(date);
      if (!c || !weekdaysOf(c).includes(isoWeekday(date))) continue;
      // EFZG §2: a holiday is credited only when it cost the work: no paid minutes on that day
      if ((paidByDate.get(date) ?? 0) > 0 || clockDates.has(date)) continue;
      if ([...credited.keys()].some((k) => k.endsWith(`|${date}`))) continue;
      if (sickWithinLimit.get(date) === false) continue;
      credit('holiday', date, homeId, null, c);
    }

    for (const g of creditGroups.values()) {
      acc(g.storeId).items.push({
        component: g.component,
        componentKey: g.component,
        minutes: g.minutes,
        rateCents: g.rate,
        basisPoints: null,
        amountCents: g.rate === null ? 0 : roundHalfUp(g.minutes * g.rate, 60),
        taxFreeCents: null,
        contractId: g.c.id,
        kind: null,
        order: g.c.validFrom,
      });
    }
    // WORKED_DURING_ABSENCE
    for (const a of member.absences) {
      if (a.type === 'other' && !a.paid) continue;
      for (const [date, minutes] of paidByDate) {
        if (minutes > 0 && date >= a.startDate && date <= a.endDate)
          acc(a.storeId).workedInAbsence.add(date);
      }
    }

    // ---- salary, target, extra hours ----
    const paidMinutes = [...paidByStore.values()].reduce((x, y) => x + y, 0);
    const creditMinutesAll = [...accs.values()].reduce(
      (sum, a) => sum + a.credits.reduce((s, c) => s + c.minutes, 0),
      0,
    );
    const counted = paidMinutes + creditMinutesAll;
    let target = 0;
    for (const { contract: c, days } of segments) {
      // contract target: weekly minutes × 13 / 3 per month, pro rata by calendar days
      target += roundHalfUp(c.weeklyMinutes * 13 * days, 3 * daysInMonth);
      if (c.payType === 'hourly' || c.monthlySalaryCents === null) continue;
      home.items.push({
        component: 'salary',
        componentKey: 'salary',
        minutes: null,
        rateCents: null,
        basisPoints: null,
        amountCents: roundHalfUp(c.monthlySalaryCents * days, daysInMonth),
        taxFreeCents: null,
        contractId: c.id,
        kind: null,
        order: c.validFrom,
      });
    }
    const hasContract = segments.length > 0;
    const extraContract = [...segments]
      .reverse()
      .map((s) => s.contract)
      .find(
        (c) =>
          c.payType === 'fixed_plus_hourly' &&
          c.extraHoursEnabled &&
          c.extraHourlyRateCents !== null,
      );
    if (extraContract?.extraHourlyRateCents != null && counted > target) {
      const minutes = counted - target;
      home.items.push({
        component: 'extra_hours',
        componentKey: 'extra_hours',
        minutes,
        rateCents: extraContract.extraHourlyRateCents,
        basisPoints: null,
        amountCents: roundHalfUp(minutes * extraContract.extraHourlyRateCents, 60),
        taxFreeCents: null,
        contractId: extraContract.id,
        kind: null,
        order: extraContract.validFrom,
      });
    }

    // ---- warnings and lines ----
    const grossOf = (a: StoreAcc): number => a.items.reduce((s, i) => s + i.amountCents, 0);
    const memberGross = [...accs.values()].reduce((s, a) => s + grossOf(a), 0);
    const minijob =
      segments.some((s) => s.contract.type === 'minijob') && memberGross > input.minijobCapCents;
    let salaryRate: number | null = null;
    const salarySegments = segments.filter((s) => s.contract.payType !== 'hourly');
    if (salarySegments.some((s) => !exemptFromMinimumWage(s.contract)) && counted > 0) {
      const pay = home.items
        .filter((i) => i.component === 'salary' || i.component === 'extra_hours')
        .reduce((s, i) => s + i.amountCents, 0);
      salaryRate = roundHalfUp(pay * 60, counted);
    }
    const difference = hasContract ? counted - target : null;
    const unlockedStores = [...accs.keys()].filter((id) => !storeOf(id).monthLocked).sort(cmp);

    const warningsOf = (a: StoreAcc, isHome: boolean): PayrollWarning[] => {
      const out: PayrollWarning[] = [];
      const add = (code: PayrollWarningCode, details: Details | null = null): void => {
        out.push({ code, details });
      };
      const dates = (set: Set<string>): string[] => [...set].sort(cmp);
      if (a.pending > 0) add('UNPLANNED_PENDING', { minutes: a.pending });
      if (a.openDates.size > 0) add('OPEN_ENTRY', { dates: dates(a.openDates) });
      if (a.missingBreakDates.size > 0) add('MISSING_BREAK', { dates: dates(a.missingBreakDates) });
      if (a.afterLockDates.size > 0) add('ENTRY_AFTER_LOCK', { dates: dates(a.afterLockDates) });
      if (a.noContractDates.size > 0) add('NO_CONTRACT', { dates: dates(a.noContractDates) });
      const belowRate =
        a.lowestRate ??
        (isHome && salaryRate !== null && salaryRate < input.minimumWageCents ? salaryRate : null);
      if (belowRate !== null)
        add('BELOW_MINIMUM_WAGE', { rateCents: belowRate, minimumCents: input.minimumWageCents });
      if (minijob) add('MINIJOB_CAP_EXCEEDED');
      if (isHome && difference !== null && difference < 0) {
        add('CONTRACT_HOURS_NOT_MET', { differenceMinutes: difference });
      }
      if (a.sickLimit !== null) add('SICK_PAY_LIMIT_REACHED', { lastPaidDate: a.sickLimit });
      if (a.waitingDates.size > 0) add('SICK_IN_WAITING_PERIOD', { dates: dates(a.waitingDates) });
      if (a.workedInAbsence.size > 0)
        add('WORKED_DURING_ABSENCE', { dates: dates(a.workedInAbsence) });
      for (const id of [...a.adjusted].sort(cmp)) add('VACATION_DAYS_ADJUSTED', { absenceId: id });
      if (a.noSurchargeBase) add('NO_SURCHARGE_BASE');
      return out;
    };

    const lastContract = segments[segments.length - 1]?.contract ?? null;
    const memberLines: PayrollLine[] = [];
    for (const id of storeIdsSorted) {
      const a = acc(id);
      const isHome = id === homeId;
      const items = a.items
        .sort(
          (x, y) =>
            payComponents.indexOf(x.component) - payComponents.indexOf(y.component) ||
            cmp(x.componentKey, y.componentKey) ||
            (x.rateCents ?? -1) - (y.rateCents ?? -1) ||
            cmp(x.order, y.order) ||
            (x.basisPoints ?? 0) - (y.basisPoints ?? 0),
        )
        .map((i): PayrollItem => ({
          component: i.component,
          componentKey: i.componentKey,
          minutes: i.minutes,
          rateCents: i.rateCents,
          basisPoints: i.basisPoints,
          amountCents: i.amountCents,
          taxFreeCents: i.taxFreeCents,
          contractId: i.contractId,
        }));
      const surchargeMinutes = Object.fromEntries(surchargeKinds.map((k) => [k, 0])) as Record<
        SurchargeKind,
        number
      >;
      for (const i of a.items)
        if (i.kind && i.minutes !== null) surchargeMinutes[i.kind] += i.minutes;
      const creditMinutes = Object.fromEntries(creditKinds.map((k) => [k, 0])) as Record<
        CreditKind,
        number
      >;
      for (const c of a.credits) creditMinutes[c.kind] += c.minutes;
      memberLines.push({
        memberId: member.memberId,
        storeId: id,
        home: isHome,
        employmentType: lastContract?.type ?? null,
        payType: lastContract?.payType ?? null,
        plannedMinutes: a.planned,
        workedMinutes: a.worked,
        paidMinutes: a.plannedPaid + a.approved,
        plannedPaidMinutes: a.plannedPaid,
        approvedUnplannedMinutes: a.approved,
        pendingUnplannedMinutes: a.pending,
        surchargeMinutes,
        creditMinutes,
        credits: [...a.credits].sort((x, y) => cmp(x.date, y.date) || cmp(x.kind, y.kind)),
        targetMinutes: isHome && hasContract ? target : null,
        countedMinutes: isHome && hasContract ? counted : null,
        differenceMinutes: isHome ? difference : null,
        items,
        grossCents: items.reduce((s, i) => s + i.amountCents, 0),
        taxFreeCents: items.reduce((s, i) => s + (i.taxFreeCents ?? 0), 0),
        warnings: warningsOf(a, isHome),
      });
    }

    const summaryWarnings: PayrollWarning[] = [];
    if (minijob) {
      summaryWarnings.push({
        code: 'MINIJOB_CAP_EXCEEDED',
        details: { grossCents: memberGross, capCents: input.minijobCapCents },
      });
    }
    if (difference !== null && difference < 0) {
      summaryWarnings.push({
        code: 'CONTRACT_HOURS_NOT_MET',
        details: { differenceMinutes: difference },
      });
    }
    if (unlockedStores.length > 0) {
      summaryWarnings.push({
        code: 'OTHER_STORE_MONTH_OPEN',
        details: { storeIds: unlockedStores },
      });
    }
    return {
      lines: memberLines,
      summary: {
        memberId: member.memberId,
        homeStoreId: homeId,
        grossCents: memberGross,
        paidMinutes,
        creditMinutes: creditMinutesAll,
        targetMinutes: hasContract ? target : null,
        countedMinutes: counted,
        differenceMinutes: difference,
        storeGross: memberLines.map((l) => ({ storeId: l.storeId, grossCents: l.grossCents })),
        warnings: summaryWarnings,
      },
    };
  }
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value
      .map(canonical)
      .map((v) => JSON.stringify(v))
      .sort(cmp)
      .map((s) => JSON.parse(s) as unknown);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([x], [y]) => cmp(x, y))
        .map(([k, v]) => [k, canonical(v)]),
    );
  }
  return value;
}

/**
 * Canonical JSON of the input (keys sorted, arrays in a stable order, instants as ISO strings)
 * for the backend's input hash.
 */
export function payrollFingerprintSource(input: PayrollInput): string {
  return JSON.stringify(canonical(input));
}
