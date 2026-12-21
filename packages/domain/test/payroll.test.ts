import { describe, expect, test } from 'vitest';
import { calculatePayroll, payrollFingerprintSource } from '../src/index.js';
import { day, inputOf, memberOf, std, type Spec } from './payroll-helpers.js';

const night = day('2026-12-08', '20:00', '22:00', { shift: ['20:00', '22:00', 0] });

describe('lines', () => {
  test('a vacation in another store creates a credit line there', () => {
    const spec: Spec = {
      contracts: [{ weeklyMinutes: 2400 }],
      absences: [{ storeId: 's2', startDate: '2026-12-07', endDate: '2026-12-07' }],
    };
    const result = calculatePayroll(inputOf(spec));
    const s2 = result.lines.find((l) => l.storeId === 's2');
    expect(s2?.creditMinutes.vacation).toBe(480);
    expect(s2?.home).toBe(false);
    expect(result.lines.find((l) => l.storeId === 's1')?.home).toBe(true);
  });

  test('home store: most paid minutes, tie goes to the smaller store id', () => {
    const tie: Spec = {
      member: { storeIds: ['s2', 's1'] },
      days: [std('2026-12-01', 's2'), std('2026-12-02', 's1')],
    };
    expect(calculatePayroll(inputOf(tie)).members[0]?.homeStoreId).toBe('s1');
    const more: Spec = {
      member: { storeIds: ['s1', 's2'] },
      days: [std('2026-12-01', 's2'), std('2026-12-02', 's2'), std('2026-12-03', 's1')],
    };
    expect(calculatePayroll(inputOf(more)).members[0]?.homeStoreId).toBe('s2');
  });

  test('an open entry is not paid and warned', () => {
    const open = day('2026-12-02', '10:00', '12:00', { shift: ['10:00', '12:00', 0], open: true });
    const line = calculatePayroll(inputOf({ days: [open] })).lines[0];
    expect(line?.grossCents).toBe(0);
    expect(line?.warnings).toEqual([{ code: 'OPEN_ENTRY', details: { dates: ['2026-12-02'] } }]);
  });

  test('flag after_lock is warned', () => {
    const late = day('2026-12-02', '10:00', '12:00', {
      shift: ['10:00', '12:00', 0],
      flags: ['after_lock'],
    });
    const line = calculatePayroll(inputOf({ days: [late] })).lines[0];
    expect(line?.warnings.map((w) => w.code)).toEqual(['ENTRY_AFTER_LOCK']);
  });

  test('entries without a contract count minutes but pay nothing', () => {
    const spec: Spec = { contracts: [{ validFrom: '2026-12-10' }], days: [std('2026-12-02')] };
    const line = calculatePayroll(inputOf(spec)).lines[0];
    expect(line?.paidMinutes).toBe(480);
    expect(line?.items).toEqual([]);
    expect(line?.warnings).toEqual([{ code: 'NO_CONTRACT', details: { dates: ['2026-12-02'] } }]);
  });

  test('work inside a vacation is warned', () => {
    const spec: Spec = {
      contracts: [{ weeklyMinutes: 2400 }],
      days: [std('2026-12-08')],
      absences: [{ startDate: '2026-12-07', endDate: '2026-12-09' }],
    };
    const codes = calculatePayroll(inputOf(spec)).lines[0]?.warnings.map((w) => w.code);
    expect(codes).toContain('WORKED_DURING_ABSENCE');
  });

  test('a salary without weekly hours has no surcharge base', () => {
    const spec: Spec = {
      contracts: [{ payType: 'fixed', hourlyRateCents: null, monthlySalaryCents: 300_000 }],
      days: [night],
    };
    const line = calculatePayroll(inputOf(spec)).lines[0];
    const surcharge = line?.items.find((i) => i.component === 'surcharge');
    expect(surcharge).toMatchObject({ minutes: 120, amountCents: 0, taxFreeCents: 0 });
    expect(line?.warnings.map((w) => w.code)).toEqual(['NO_SURCHARGE_BASE']);
  });

  test('an unlocked store is flagged on the summary', () => {
    const spec: Spec = { lockedS2: false, member: { storeIds: ['s1', 's2'] } };
    const summary = calculatePayroll(inputOf(spec)).members[0];
    expect(summary?.warnings).toEqual([
      { code: 'OTHER_STORE_MONTH_OPEN', details: { storeIds: ['s2'] } },
    ]);
  });

  test('a store without rules pays no surcharges', () => {
    const line = calculatePayroll(inputOf({ rules: [], days: [night] })).lines[0];
    expect(line?.items.map((i) => i.component)).toEqual(['base']);
  });

  test('malformed input throws', () => {
    expect(() => calculatePayroll(inputOf({ month: '2026-13' }))).toThrow(RangeError);
    expect(() =>
      calculatePayroll(inputOf({ contracts: [{ hourlyRateCents: 2_000_000 }] })),
    ).toThrow(RangeError);
  });
});

describe('determinism', () => {
  const spec: Spec = {
    contracts: [{ weeklyMinutes: 2400 }],
    days: [std('2026-12-01'), std('2026-12-02')],
    absences: [{ startDate: '2026-12-07', endDate: '2026-12-08' }],
  };

  test('equal inputs give equal results', () => {
    expect(calculatePayroll(inputOf(spec))).toEqual(calculatePayroll(inputOf(spec)));
  });

  test('fingerprint ignores array order and sees changes', () => {
    const input = inputOf(spec);
    const member = input.members[0];
    if (!member) throw new Error('missing member');
    const reordered = {
      ...input,
      stores: [...input.stores].reverse(),
      members: [{ ...member, entries: [...member.entries].reverse() }],
    };
    expect(payrollFingerprintSource(reordered)).toBe(payrollFingerprintSource(input));
    const changed = {
      ...input,
      members: [
        {
          ...member,
          entries: member.entries.map((e, i) =>
            i === 0 ? { ...e, plannedOverlapMinutes: e.plannedOverlapMinutes - 1 } : e,
          ),
        },
      ],
    };
    expect(payrollFingerprintSource(changed)).not.toBe(payrollFingerprintSource(input));
  });

  test('members of one input are independent', () => {
    const both = calculatePayroll(inputOf(spec, [memberOf(spec, 'm1'), memberOf(spec, 'm2')]));
    expect(both.lines.map((l) => l.memberId)).toEqual(['m1', 'm2']);
  });
});

describe('review fixes', () => {
  const withRegions = (spec: Spec, regions: Record<string, string>, locked = true) => {
    const input = inputOf(spec);
    return {
      ...input,
      stores: input.stores.map((s) => ({
        ...s,
        region: regions[s.id] ?? s.region,
        monthLocked: locked,
      })),
    };
  };
  const weekly = { weeklyMinutes: 2400 };

  test.each(['vacation', 'sick'] as const)(
    'a %s in a store of another region never credits a date twice',
    (type) => {
      const spec: Spec = {
        month: '2026-11',
        contracts: [weekly],
        absences: [{ type, storeId: 's2', startDate: '2026-11-16', endDate: '2026-11-20' }],
      };
      const result = calculatePayroll(withRegions(spec, { s1: 'DE-SN', s2: 'DE-BE' }));
      const credits = result.lines.flatMap((l) => l.credits);
      const dates = credits.map((c) => c.date);
      expect(new Set(dates).size).toBe(dates.length);
      expect(dates).toHaveLength(5);
      expect(credits.find((c) => c.date === '2026-11-18')?.kind).toBe('holiday');
      expect(result.members[0]?.creditMinutes).toBe(5 * 480);
    },
  );

  test('a half-day vacation warns that the days were adjusted', () => {
    const spec: Spec = {
      contracts: [weekly],
      absences: [{ startDate: '2026-12-02', endDate: '2026-12-02', vacationHalfDays: 1 }],
    };
    const line = calculatePayroll(inputOf(spec)).lines[0];
    expect(line?.warnings).toContainEqual({
      code: 'VACATION_DAYS_ADJUSTED',
      details: { absenceId: 'a1' },
    });
    expect(line?.creditMinutes.vacation).toBe(480);
  });

  test('a night shift into a holiday gets no holiday credit', () => {
    const spec: Spec = {
      contracts: [weekly],
      days: [day('2026-12-24', '22:00', '06:00', { shift: ['22:00', '06:00', 0] })],
    };
    const line = calculatePayroll(inputOf(spec)).lines[0];
    expect(line?.items.map((i) => i.component)).not.toContain('holiday_credit');
  });

  test.each([
    ['negative minutes', { days: [day('2026-12-02', '10:00', '12:00', { overlap: -5 })] }],
    [
      'fractional minutes',
      { days: [day('2026-12-02', '10:00', '12:00', { overlap: 1.5, approved: 0 })] },
    ],
    [
      'a rate override above the limit',
      { overrides: [{ storeId: 's1', validFrom: '2026-01-01', hourlyRateCents: 2_000_000 }] },
    ],
    [
      'a derived surcharge base above the limit',
      {
        contracts: [
          {
            payType: 'fixed' as const,
            hourlyRateCents: null,
            monthlySalaryCents: 1_000_000_000,
            weeklyMinutes: 1,
          },
        ],
        days: [night],
      },
    ],
  ] satisfies [string, Spec][])('rejects %s', (_name, spec) => {
    expect(() => calculatePayroll(inputOf(spec))).toThrow(RangeError);
  });

  test('rejects an unknown surcharge rule kind', () => {
    const input = inputOf({ days: [night] });
    const rule = { ...(input.stores[0]?.surchargeRules[0] as object), kind: 'weekend' };
    const bad = {
      ...input,
      stores: input.stores.map((s) => ({ ...s, surchargeRules: [rule as never] })),
    };
    expect(() => calculatePayroll(bad)).toThrow(RangeError);
  });

  test('summary store ids do not depend on input order', () => {
    const run = (ids: string[]) => {
      const input = withRegions({ member: { storeIds: ids } }, {}, false);
      return calculatePayroll(input).members[0]?.warnings;
    };
    expect(run(['s2', 's1'])).toEqual(run(['s1', 's2']));
    expect(run(['s2', 's1'])).toEqual([
      { code: 'OTHER_STORE_MONTH_OPEN', details: { storeIds: ['s1', 's2'] } },
    ]);
  });
});
