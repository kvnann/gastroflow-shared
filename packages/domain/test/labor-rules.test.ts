import { expect, test } from 'vitest';
import {
  addDays,
  checkMemberShifts,
  checkShift,
  hardLaborRuleCodes,
  laborContextWindow,
  laborRuleCodes,
  laborRulesFor,
  suggestedBreakMinutes,
  type LaborContext,
  type LaborShift,
  type LaborViolation,
} from '../src/index.js';

const rules = laborRulesFor('DE', '2026-12-14');
const s = (o: Partial<LaborShift>): LaborShift => ({
  id: 'c',
  storeId: 'A',
  date: '2026-12-14',
  startTime: '09:00',
  endTime: '17:00',
  plannedBreakMinutes: 30,
  timeZone: 'Europe/Berlin',
  restMinutes: 660,
  ...o,
});
const adult = (others: LaborShift[] = []): LaborContext => ({
  rules,
  birthDate: '1990-05-01',
  others,
});
const minor = (birthDate: string, others: LaborShift[] = []): LaborContext => ({
  rules,
  birthDate,
  others,
});
const check = (candidate: LaborShift, context: LaborContext): LaborViolation[] => {
  const result = checkShift(candidate, context);
  if (!result) throw new Error('shift has no positive length');
  return result;
};
const codes = (v: LaborViolation[]) => v.map((x) => x.code);

test('10 h of work pass, 10 h 15 do not', () => {
  expect(
    check(s({ startTime: '08:00', endTime: '18:45', plannedBreakMinutes: 45 }), adult()),
  ).toEqual([]);
  expect(
    check(s({ startTime: '08:00', endTime: '19:00', plannedBreakMinutes: 45 }), adult()),
  ).toContainEqual({
    code: 'MAX_DAILY_MINUTES',
    severity: 'hard',
    limit: 600,
    actual: 615,
    conflictingShiftId: null,
  });
});
test('daily work is summed across stores of the same date', () => {
  const other = s({
    id: 'b1',
    storeId: 'B',
    startTime: '06:00',
    endTime: '11:00',
    plannedBreakMinutes: 0,
  });
  expect(
    codes(
      check(s({ startTime: '15:00', endTime: '21:00', plannedBreakMinutes: 0 }), adult([other])),
    ),
  ).toEqual(['MAX_DAILY_MINUTES']);
});
test('rest after a shift that ends past midnight', () => {
  const night = s({ id: 'n', startTime: '18:00', endTime: '02:00' });
  expect(
    check(
      s({ date: '2026-12-15', startTime: '12:00', endTime: '16:00', plannedBreakMinutes: 0 }),
      adult([night]),
    ),
  ).toContainEqual({
    code: 'REST_PERIOD',
    severity: 'hard',
    limit: 660,
    actual: 600,
    conflictingShiftId: 'n',
  });
  expect(
    check(
      s({ date: '2026-12-15', startTime: '13:00', endTime: '17:00', plannedBreakMinutes: 0 }),
      adult([night]),
    ),
  ).toEqual([]);
});
test('larger rest setting of the two stores applies', () => {
  const night = s({
    id: 'n',
    storeId: 'B',
    startTime: '18:00',
    endTime: '02:00',
    restMinutes: 660,
  });
  expect(
    codes(
      check(
        s({
          date: '2026-12-15',
          startTime: '12:00',
          endTime: '16:00',
          plannedBreakMinutes: 0,
          restMinutes: 600,
        }),
        adult([night]),
      ),
    ),
  ).toEqual(['REST_PERIOD']);
});
test('split shifts on one date are not a rest violation', () => {
  expect(
    check(
      s({ startTime: '20:00', endTime: '23:00', plannedBreakMinutes: 0 }),
      adult([s({ id: 'm', startTime: '06:00', endTime: '10:00', plannedBreakMinutes: 0 })]),
    ),
  ).toEqual([]);
});
test('rest across the spring-forward night counts real minutes', () => {
  const evening = s({
    id: 'e',
    date: '2026-03-28',
    startTime: '18:00',
    endTime: '23:00',
    plannedBreakMinutes: 0,
  });
  expect(
    check(
      s({ date: '2026-03-29', startTime: '10:00', endTime: '14:00', plannedBreakMinutes: 0 }),
      adult([evening]),
    ),
  ).toContainEqual(expect.objectContaining({ code: 'REST_PERIOD', actual: 600 }));
});
test('overlap in another store, touching is fine', () => {
  expect(
    check(
      s({}),
      adult([
        s({ id: 'b1', storeId: 'B', startTime: '16:00', endTime: '20:00', plannedBreakMinutes: 0 }),
      ]),
    ),
  ).toContainEqual(expect.objectContaining({ code: 'OVERLAP', conflictingShiftId: 'b1' }));
  expect(
    codes(
      check(
        s({}),
        adult([
          s({
            id: 'b2',
            storeId: 'B',
            startTime: '17:00',
            endTime: '20:00',
            plannedBreakMinutes: 0,
          }),
        ]),
      ),
    ),
  ).not.toContain('OVERLAP');
});
test.each([
  ['09:00', '15:30', 30, null],
  ['09:00', '15:30', 0, 30],
  ['09:00', '16:00', 15, 30],
  ['08:00', '18:30', 30, 45],
])(
  'adult %s–%s with %i min break → required %s',
  (startTime, endTime, plannedBreakMinutes, limit) => {
    const v = check(s({ startTime, endTime, plannedBreakMinutes }), adult()).find(
      (x) => x.code === 'BREAK_TOO_SHORT',
    );
    expect(v?.limit ?? null).toBe(limit);
  },
);
test.each([
  [360, false, 0],
  [390, false, 30],
  [570, false, 30],
  [600, false, 45],
  [300, true, 30],
  [420, true, 60],
])('suggested break for %i min span (minor %s) is %i', (span, isMinorShift, expected) => {
  expect(suggestedBreakMinutes(span, isMinorShift, rules)).toBe(expected);
});
test('minor: 8 h per day and longer rest', () => {
  expect(
    check(
      s({ startTime: '09:00', endTime: '18:15', plannedBreakMinutes: 60 }),
      minor('2009-06-01'),
    ),
  ).toContainEqual(expect.objectContaining({ code: 'MAX_DAILY_MINUTES', limit: 480, actual: 495 }));
  const late = s({ id: 'l', startTime: '14:00', endTime: '22:00', plannedBreakMinutes: 60 });
  expect(
    check(
      s({ date: '2026-12-15', startTime: '09:00', endTime: '13:00', plannedBreakMinutes: 0 }),
      minor('2009-06-01', [late]),
    ),
  ).toContainEqual(expect.objectContaining({ code: 'REST_PERIOD', limit: 720, actual: 660 }));
});
test('minor night window depends on age 16 on the shift date', () => {
  const evening = { startTime: '16:00', endTime: '22:00', plannedBreakMinutes: 30 };
  expect(check(s({ ...evening }), minor('2010-12-15'))).toContainEqual(
    expect.objectContaining({ code: 'MINOR_NIGHT', limit: 1200, actual: 1320 }),
  );
  expect(check(s({ ...evening, date: '2026-12-15' }), minor('2010-12-15'))).toEqual([]);
  expect(
    check(
      s({ startTime: '16:15', endTime: '22:15', plannedBreakMinutes: 30 }),
      minor('2009-06-01'),
    ),
  ).toContainEqual(expect.objectContaining({ code: 'MINOR_NIGHT', limit: 1320, actual: 1335 }));
  expect(
    check(s({ startTime: '05:30', endTime: '10:00', plannedBreakMinutes: 0 }), minor('2009-06-01')),
  ).toContainEqual(expect.objectContaining({ code: 'MINOR_NIGHT', limit: 360, actual: 330 }));
});
test('minor week: 5 days and 40 h', () => {
  const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map(
    (date, i) =>
      s({
        id: `w${String(i)}`,
        date,
        startTime: '09:00',
        endTime: '18:00',
        plannedBreakMinutes: 60,
      }),
  );
  expect(
    codes(
      check(
        s({ date: '2026-12-19', startTime: '10:00', endTime: '12:00', plannedBreakMinutes: 0 }),
        minor('2009-06-01', week),
      ),
    ),
  ).toEqual(['MINOR_WEEKLY_MAX', 'MINOR_MAX_DAYS']);
});
test('turning 18 lifts the minor rules', () => {
  expect(
    check(
      s({ date: '2026-12-15', startTime: '08:00', endTime: '18:45', plannedBreakMinutes: 45 }),
      minor('2008-12-15'),
    ),
  ).toEqual([]);
});
test('soft: more than 48 h planned in a week', () => {
  const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map(
    (date, i) =>
      s({
        id: `w${String(i)}`,
        date,
        startTime: '08:00',
        endTime: '18:45',
        plannedBreakMinutes: 45,
      }),
  );
  expect(
    check(
      s({ date: '2026-12-19', startTime: '09:00', endTime: '11:00', plannedBreakMinutes: 0 }),
      adult(week),
    ),
  ).toEqual([
    {
      code: 'WEEKLY_AVERAGE',
      severity: 'soft',
      limit: 2880,
      actual: 3120,
      conflictingShiftId: null,
    },
  ]);
});
test('soft: fewer than 15 free Sundays projected', () => {
  const sundays = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      s({
        id: `su${String(i)}`,
        date: addDays('2026-01-04', 7 * i),
        startTime: '10:00',
        endTime: '14:00',
        plannedBreakMinutes: 0,
      }),
    );
  const candidate = s({
    date: '2026-12-20',
    startTime: '10:00',
    endTime: '14:00',
    plannedBreakMinutes: 0,
  });
  expect(check(candidate, adult(sundays(37)))).toContainEqual(
    expect.objectContaining({ code: 'SUNDAYS_FREE', severity: 'soft', limit: 15, actual: 14 }),
  );
  expect(codes(check(candidate, adult(sundays(36))))).not.toContain('SUNDAYS_FREE');
});
test('rule set lookup', () => {
  expect(rules.id).toBe('DE-2026-01');
  expect(() => laborRulesFor('AZ', '2026-12-14')).toThrow(RangeError);
  expect(() => laborRulesFor('DE', '2025-12-31')).toThrow(RangeError);
  expect(Object.isFrozen(rules.adult.breaks)).toBe(true);
});
test('rule codes: nine, hard ones first', () => {
  expect(laborRuleCodes).toHaveLength(9);
  expect(hardLaborRuleCodes).toEqual(laborRuleCodes.slice(0, 7));
});
test('a candidate listed among the others is ignored', () => {
  expect(check(s({}), adult([s({})]))).toEqual([]);
});
test('context window covers the week and one day either side', () => {
  expect(laborContextWindow('2026-12-17')).toEqual({ from: '2026-12-13', to: '2026-12-21' });
});
test('checkMemberShifts flags both sides of an overlap', () => {
  const r = checkMemberShifts(
    [s({ id: 'a' }), s({ id: 'b', startTime: '16:00', endTime: '20:00', plannedBreakMinutes: 0 })],
    { rules, birthDate: null },
  );
  expect(codes(r.get('a') ?? [])).toContain('OVERLAP');
  expect(codes(r.get('b') ?? [])).toContain('OVERLAP');
});
test('checkMemberShifts agrees with checkShift and scales to a long plan', () => {
  const shifts = Array.from({ length: 300 }, (_, i) =>
    s({
      id: `x${String(i)}`,
      date: addDays('2026-11-02', Math.floor(i / 2)),
      startTime: i % 2 ? '14:00' : '08:00',
      endTime: i % 2 ? '20:00' : '13:00',
      plannedBreakMinutes: 0,
    }),
  );
  const result = checkMemberShifts(shifts, { rules, birthDate: null });
  expect(result.size).toBe(300);
  for (const shift of [shifts[7], shifts[150]]) {
    if (!shift) throw new Error('missing');
    expect(result.get(shift.id)).toEqual(check(shift, { rules, birthDate: null, others: shifts }));
  }
});

test('minor break thresholds are exclusive at 270 and 360 work minutes', () => {
  const brk = (startTime: string, endTime: string, plannedBreakMinutes: number) =>
    check(s({ startTime, endTime, plannedBreakMinutes }), minor('2009-06-01')).find(
      (x) => x.code === 'BREAK_TOO_SHORT',
    );
  expect(brk('09:00', '13:30', 0)).toBeUndefined();
  expect(brk('09:00', '13:31', 0)?.limit).toBe(30);
  expect(brk('09:00', '15:30', 30)).toBeUndefined();
  expect(brk('09:00', '15:31', 30)?.limit).toBe(60);
});
test('adult 540 work minutes still need only 30', () => {
  const v = check(s({ startTime: '08:00', endTime: '17:30', plannedBreakMinutes: 30 }), adult());
  expect(codes(v)).not.toContain('BREAK_TOO_SHORT');
});
test('minor rest of exactly 720 passes', () => {
  const late = s({ id: 'l', startTime: '14:00', endTime: '20:00', plannedBreakMinutes: 30 });
  expect(
    check(
      s({ date: '2026-12-15', startTime: '08:00', endTime: '12:00', plannedBreakMinutes: 0 }),
      minor('2009-06-01', [late]),
    ),
  ).toEqual([]);
});
test('rest across the autumn change day counts the extra hour', () => {
  const evening = s({
    id: 'e',
    date: '2026-10-24',
    startTime: '18:00',
    endTime: '23:00',
    plannedBreakMinutes: 0,
  });
  // 23:00 CEST to 09:00 CET is 11 real hours.
  expect(
    check(
      s({ date: '2026-10-25', startTime: '09:00', endTime: '13:00', plannedBreakMinutes: 0 }),
      adult([evening]),
    ),
  ).toEqual([]);
  expect(
    check(
      s({ date: '2026-10-25', startTime: '08:59', endTime: '13:00', plannedBreakMinutes: 0 }),
      adult([evening]),
    ),
  ).toContainEqual(expect.objectContaining({ code: 'REST_PERIOD', actual: 659 }));
});
test('an overnight shift of a minor is past the allowed window', () => {
  expect(
    check(
      s({ startTime: '18:00', endTime: '02:00', plannedBreakMinutes: 60 }),
      minor('2009-06-01'),
    ),
  ).toContainEqual(expect.objectContaining({ code: 'MINOR_NIGHT', limit: 1320, actual: 1560 }));
});
test('ties are ordered by shift id regardless of input order', () => {
  const a = s({ id: 'a', storeId: 'B', plannedBreakMinutes: 0 });
  const b = s({ id: 'b', storeId: 'C', plannedBreakMinutes: 0 });
  const cand = s({ id: 'z' });
  const first = check(cand, adult([a, b]));
  expect(check(cand, adult([b, a]))).toEqual(first);
  expect(first.filter((v) => v.code === 'OVERLAP').map((v) => v.conflictingShiftId)).toEqual([
    'a',
    'b',
  ]);
});
test('rule code lists are frozen', () => {
  expect(Object.isFrozen(laborRuleCodes)).toBe(true);
  expect(Object.isFrozen(hardLaborRuleCodes)).toBe(true);
});

test.each([
  ['02:30', '03:00'],
  ['02:00', '03:00'],
])('a shift %s–%s inside the spring-forward gap is invalid input, not a violation', (a, b) => {
  const gap = s({ date: '2026-03-29', startTime: a, endTime: b });
  expect(checkShift(gap, adult())).toBeNull();
  expect(
    checkMemberShifts([gap, s({ id: 'ok', date: '2026-03-30' })], adult()).get('c'),
  ).toBeNull();
  expect(checkShift(s({ date: '2026-03-30' }), adult([gap]))).toEqual([]);
});
