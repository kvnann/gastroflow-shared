import {
  addDays,
  surchargePresets,
  toInstant,
  type PaidTimeEntry,
  type PayrollAbsenceInput,
  type PayrollContractInput,
  type PayrollInput,
  type PayrollMemberInput,
  type PayrollShiftInput,
  type PayrollStoreInput,
  type SurchargeRuleInput,
} from '../src/index.js';

export const zone = 'Europe/Berlin';
export const at = (date: string, time: string): Date => toInstant(date, time, zone);

export const presetRules: SurchargeRuleInput[] = surchargePresets('DE', '2026-12-01').map(
  (r, i) => ({
    ...r,
    id: `r${String(i + 1)}`,
  }),
);

export interface DayOptions {
  pause?: [string, string];
  /** `[start, end, plannedBreakMinutes]` of the published shift. */
  shift?: [string, string, number];
  overlap?: number;
  approved?: number;
  pending?: number;
  flags?: string[];
  store?: string;
  open?: boolean;
}

export interface DaySpec {
  date: string;
  start: string;
  end: string;
  options: DayOptions;
}

export function day(date: string, start: string, end: string, options: DayOptions = {}): DaySpec {
  return { date, start, end, options };
}

/** Standard day: shift 10:00–18:30 with 30 minutes break, worked with a 14:00–14:30 pause. */
export const std = (date: string, store = 's1'): DaySpec =>
  day(date, '10:00', '18:30', { pause: ['14:00', '14:30'], shift: ['10:00', '18:30', 30], store });

export function weekdays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (wd >= 1 && wd <= 5) out.push(d);
  }
  return out;
}

const endDateOf = (date: string, start: string, end: string): string =>
  end <= start ? addDays(date, 1) : date;

function build(specs: readonly DaySpec[]): {
  entries: PaidTimeEntry[];
  shifts: PayrollShiftInput[];
} {
  const entries: PaidTimeEntry[] = [];
  const shifts: PayrollShiftInput[] = [];
  specs.forEach((spec, index) => {
    const { date, start, end, options } = spec;
    const storeId = options.store ?? 's1';
    const startAt = at(date, start);
    const endAt = at(endDateOf(date, start, end), end);
    const breaks = options.pause
      ? [{ start: at(date, options.pause[0]), end: at(date, options.pause[1]) }]
      : [];
    const pauseMs = breaks.reduce((s, b) => s + b.end.getTime() - b.start.getTime(), 0);
    const worked = Math.round((endAt.getTime() - startAt.getTime() - pauseMs) / 60_000);
    let overlap = 0;
    const entryShifts: { start: Date; end: Date }[] = [];
    if (options.shift) {
      const [s, e, breakMinutes] = options.shift;
      const shiftStart = at(date, s);
      const shiftEnd = at(endDateOf(date, s, e), e);
      entryShifts.push({ start: shiftStart, end: shiftEnd });
      shifts.push({
        id: `sh${String(index)}`,
        storeId,
        date,
        start: shiftStart,
        end: shiftEnd,
        plannedBreakMinutes: breakMinutes,
      });
      overlap = Math.min(
        worked,
        Math.round((shiftEnd.getTime() - shiftStart.getTime()) / 60_000) - breakMinutes,
      );
    }
    overlap = options.overlap ?? overlap;
    entries.push({
      key: `e${String(index).padStart(3, '0')}`,
      storeId,
      workDate: date,
      startAt,
      endAt: options.open ? null : endAt,
      breaks,
      shifts: entryShifts,
      workedMinutes: worked,
      plannedOverlapMinutes: overlap,
      unplannedMinutes: Math.max(0, worked - overlap),
      approvedUnplannedMinutes: options.approved ?? 0,
      pendingUnplannedMinutes: options.pending ?? 0,
      flags: options.flags ?? [],
    });
  });
  return { entries, shifts };
}

export const contractDefaults: PayrollContractInput = {
  id: 'c1',
  type: 'part_time',
  validFrom: '2025-01-01',
  validTo: null,
  weeklyMinutes: 0,
  workingDaysPerWeek: 5,
  workingWeekdays: null,
  payType: 'hourly',
  hourlyRateCents: 1500,
  monthlySalaryCents: null,
  extraHourlyRateCents: null,
  extraHoursEnabled: false,
};

export interface Spec {
  month?: string;
  minimumWageCents?: number;
  contracts?: Partial<PayrollContractInput>[];
  days?: DaySpec[];
  absences?: (Partial<PayrollAbsenceInput> & { startDate: string; endDate: string })[];
  extraShifts?: {
    date: string;
    start: string;
    end: string;
    breakMinutes: number;
    store?: string;
  }[];
  rules?: SurchargeRuleInput[];
  member?: Partial<PayrollMemberInput>;
  overrides?: PayrollMemberInput['rateOverrides'];
  lockedS2?: boolean;
}

export function stores(
  rules: SurchargeRuleInput[] = presetRules,
  lockedS2 = true,
): PayrollStoreInput[] {
  return [
    { id: 's1', region: 'DE-BE', timeZone: zone, monthLocked: true, surchargeRules: rules },
    { id: 's2', region: 'DE-BE', timeZone: zone, monthLocked: lockedS2, surchargeRules: rules },
  ];
}

export function memberOf(spec: Spec, memberId = 'm1'): PayrollMemberInput {
  const { entries, shifts } = build(spec.days ?? []);
  for (const s of spec.extraShifts ?? []) {
    shifts.push({
      id: `x${s.date}`,
      storeId: s.store ?? 's1',
      date: s.date,
      start: at(s.date, s.start),
      end: at(s.date, s.end),
      plannedBreakMinutes: s.breakMinutes,
    });
  }
  const contracts = (spec.contracts ?? [{}]).map((c, i): PayrollContractInput => ({
    ...contractDefaults,
    id: `c${String(i + 1)}`,
    ...c,
  }));
  return {
    memberId,
    birthDate: null,
    employmentStart: null,
    storeIds: ['s1'],
    contracts,
    rateOverrides: spec.overrides ?? [],
    entries,
    absences: (spec.absences ?? []).map((a, i) => ({
      id: `a${String(i + 1)}`,
      storeId: 's1',
      type: 'vacation',
      paid: true,
      vacationHalfDays: null,
      ...a,
    })),
    shifts,
    ...spec.member,
  };
}

export function inputOf(
  spec: Spec,
  members: PayrollMemberInput[] = [memberOf(spec)],
): PayrollInput {
  return {
    country: 'DE',
    month: spec.month ?? '2026-12',
    minimumWageCents: spec.minimumWageCents ?? 1390,
    minijobCapCents: 60_300,
    stores: stores(spec.rules ?? presetRules, spec.lockedS2 ?? true),
    members,
  };
}
