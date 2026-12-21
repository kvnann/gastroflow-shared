import { describe, expect, test } from 'vitest';
import { calculatePayroll, type PayrollLine, type PayrollWarning } from '../src/index.js';
import { day, inputOf, memberOf, std, weekdays, type Spec } from './payroll-helpers.js';

type Row = [key: string, minutes: number | null, cents: number];

function itemsOf(line: PayrollLine): Row[] {
  return line.items
    .map((i): Row => [i.componentKey, i.minutes, i.amountCents])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[2] - b[2]));
}

const sorted = (rows: Row[]): Row[] =>
  [...rows].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[2] - b[2]));

const hours = (diff: number): PayrollWarning => ({
  code: 'CONTRACT_HOURS_NOT_MET',
  details: { differenceMinutes: diff },
});

interface Example {
  spec: Spec;
  items: Row[];
  gross: number;
  taxFree?: number;
  warnings?: PayrollWarning[];
  target?: number;
  counted?: number;
  difference?: number;
}

const stdDays = (dates: string[]): ReturnType<typeof std>[] => dates.map((d) => std(d));
const fixed = {
  payType: 'fixed' as const,
  hourlyRateCents: null,
  monthlySalaryCents: 300_000,
  weeklyMinutes: 2400,
};
const hourly2400 = { hourlyRateCents: 1400, weeklyMinutes: 2400 };
const decWeekdays = weekdays('2026-12-01', '2026-12-23');

const examples: Record<string, Example> = {
  S1: {
    spec: { days: [day('2026-12-24', '22:00', '06:00', { shift: ['22:00', '06:00', 0] })] },
    items: [
      ['base', 480, 12_000],
      ['surcharge:night:2500', 240, 1500],
      ['surcharge:night:4000', 240, 2400],
      ['surcharge:special_day:15000', 480, 18_000],
    ],
    gross: 33_900,
    taxFree: 21_900,
  },
  S2: {
    spec: {
      month: '2026-03',
      contracts: [{ hourlyRateCents: 1400 }],
      days: [day('2026-03-28', '22:00', '06:00', { shift: ['22:00', '06:00', 0] })],
    },
    items: [
      ['base', 420, 9800],
      ['surcharge:night:2500', 240, 1400],
      ['surcharge:night:4000', 180, 1680],
      ['surcharge:sunday:5000', 300, 3500],
    ],
    gross: 16_380,
  },
  S3: {
    spec: {
      month: '2026-10',
      contracts: [{ hourlyRateCents: 1400 }],
      days: [day('2026-10-24', '22:00', '06:00', { shift: ['22:00', '06:00', 0] })],
    },
    items: [
      ['base', 540, 12_600],
      ['surcharge:night:2500', 240, 1400],
      ['surcharge:night:4000', 300, 2800],
      ['surcharge:sunday:5000', 420, 4900],
    ],
    gross: 21_700,
  },
  S4: {
    spec: { days: [day('2026-12-13', '18:00', '02:00', { shift: ['18:00', '02:00', 0] })] },
    items: [
      ['base', 480, 12_000],
      ['surcharge:night:2500', 240, 1500],
      ['surcharge:night:4000', 120, 1200],
      ['surcharge:sunday:5000', 480, 6000],
    ],
    gross: 20_700,
  },
  S5: {
    spec: { days: [day('2026-12-08', '00:30', '05:30', { shift: ['00:30', '05:30', 0] })] },
    items: [
      ['base', 300, 7500],
      ['surcharge:night:2500', 300, 1875],
    ],
    gross: 9375,
  },
  S6: {
    spec: {
      days: [
        day('2026-12-31', '12:00', '20:00', {
          pause: ['15:00', '15:30'],
          shift: ['12:00', '20:00', 30],
        }),
      ],
    },
    items: [
      ['base', 450, 11_250],
      ['surcharge:special_day:12500', 330, 10_313],
    ],
    gross: 21_563,
    taxFree: 10_313,
  },
  S7: {
    spec: {
      days: [
        day('2026-12-09', '16:00', '23:30', {
          shift: ['16:00', '22:00', 0],
          approved: 60,
          pending: 30,
          flags: ['missing_break'],
        }),
      ],
    },
    items: [
      ['base', 420, 10_500],
      ['surcharge:night:2500', 180, 1125],
    ],
    gross: 11_625,
    warnings: [
      { code: 'UNPLANNED_PENDING', details: { minutes: 30 } },
      { code: 'MISSING_BREAK', details: { dates: ['2026-12-09'] } },
    ],
  },
  S8: {
    spec: {
      month: '2026-10',
      days: [day('2026-10-02', '22:00', '06:00', { shift: ['22:00', '06:00', 0] })],
    },
    items: [
      ['base', 480, 12_000],
      ['surcharge:night:2500', 240, 1500],
      ['surcharge:night:4000', 240, 2400],
      ['surcharge:holiday:12500', 360, 11_250],
    ],
    gross: 27_150,
  },
  T1: {
    spec: {
      contracts: [{ hourlyRateCents: 6000 }],
      days: [day('2026-12-08', '20:00', '21:00', { shift: ['20:00', '21:00', 0] })],
    },
    items: [
      ['base', 60, 6000],
      ['surcharge:night:2500', 60, 1500],
    ],
    gross: 7500,
    taxFree: 1250,
  },
  T2: {
    spec: {
      rules: [
        {
          id: 'n',
          kind: 'night',
          basisPoints: 3000,
          startTime: '20:00',
          endTime: '06:00',
          monthDay: null,
          carryUntil: null,
          onlyIfStartedBeforeMidnight: false,
        },
      ],
      days: [day('2026-12-08', '20:00', '00:00', { shift: ['20:00', '00:00', 0] })],
    },
    items: [
      ['base', 240, 6000],
      ['surcharge:night:3000', 240, 1800],
    ],
    gross: 7800,
    taxFree: 1500,
  },
  R1: {
    spec: {
      contracts: [{ hourlyRateCents: 1531 }],
      days: [
        day('2026-12-02', '10:00', '10:30', { shift: ['10:00', '10:30', 0] }),
        day('2026-12-03', '10:00', '10:30', { shift: ['10:00', '10:30', 0] }),
        day('2026-12-02', '21:00', '21:30', { shift: ['21:00', '21:30', 0] }),
      ],
    },
    items: [
      ['base', 90, 2297],
      ['surcharge:night:2500', 30, 191],
    ],
    gross: 2488,
  },
  HC: {
    spec: {
      contracts: [
        { hourlyRateCents: 1400, validTo: '2026-12-15' },
        { hourlyRateCents: 1500, validFrom: '2026-12-16' },
      ],
      days: stdDays(['2026-12-14', '2026-12-16']),
    },
    items: [
      ['base', 480, 11_200],
      ['base', 480, 12_000],
    ],
    gross: 23_200,
  },
  M2: {
    spec: {
      contracts: [{ type: 'minijob' }],
      days: [
        ...stdDays(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07']),
        day('2026-12-08', '10:00', '10:12', { shift: ['10:00', '10:12', 0] }),
      ],
    },
    items: [['base', 2412, 60_300]],
    gross: 60_300,
  },
  F1: {
    spec: {
      contracts: [{ ...fixed, hourlyRateCents: null }],
      days: stdDays(decWeekdays),
      absences: [{ startDate: '2026-12-24', endDate: '2026-12-31', vacationHalfDays: 10 }],
    },
    items: [
      ['salary', null, 300_000],
      ['vacation_credit', 2400, 0],
      ['holiday_credit', 480, 0],
    ],
    gross: 300_000,
    target: 10_400,
    counted: 11_040,
    difference: 640,
  },
  F2: {
    spec: {
      contracts: [
        { ...fixed, validTo: '2026-12-15' },
        { ...fixed, monthlySalaryCents: 330_000, validFrom: '2026-12-16' },
      ],
      days: stdDays(decWeekdays),
    },
    items: [
      ['salary', null, 145_161],
      ['salary', null, 170_323],
      ['holiday_credit', 480, 0],
    ],
    gross: 315_484,
    target: 10_400,
    counted: 8640,
    difference: -1760,
    warnings: [hours(-1760)],
  },
  F3: {
    spec: { contracts: [fixed], days: stdDays(['2026-12-13']) },
    items: [
      ['salary', null, 300_000],
      ['surcharge:sunday:5000', 480, 6924],
      ['holiday_credit', 480, 0],
    ],
    gross: 306_924,
    warnings: [hours(-9440)],
  },
  FP1: {
    spec: {
      contracts: [
        {
          payType: 'fixed_plus_hourly',
          hourlyRateCents: null,
          monthlySalaryCents: 200_000,
          weeklyMinutes: 1800,
          extraHourlyRateCents: 1800,
          extraHoursEnabled: true,
        },
      ],
      days: stdDays(decWeekdays),
    },
    items: [
      ['salary', null, 200_000],
      ['extra_hours', 720, 21_600],
      ['holiday_credit', 360, 0],
    ],
    gross: 221_600,
    difference: 720,
  },
  FP2: {
    spec: {
      contracts: [
        {
          payType: 'fixed_plus_hourly',
          hourlyRateCents: null,
          monthlySalaryCents: 200_000,
          weeklyMinutes: 1800,
          extraHourlyRateCents: null,
          extraHoursEnabled: false,
        },
      ],
      days: stdDays(decWeekdays),
    },
    items: [
      ['salary', null, 200_000],
      ['holiday_credit', 360, 0],
    ],
    gross: 200_000,
    difference: 720,
  },
  V1: {
    spec: {
      contracts: [{ weeklyMinutes: 1200, workingDaysPerWeek: 4, workingWeekdays: [1, 2, 3, 4] }],
      absences: [{ startDate: '2026-12-07', endDate: '2026-12-11', vacationHalfDays: 8 }],
      extraShifts: [{ date: '2026-12-08', start: '10:00', end: '16:00', breakMinutes: 30 }],
    },
    items: [['vacation_credit', 1230, 30_750]],
    gross: 30_750,
    warnings: [hours(-3970)],
  },
  K1: {
    spec: {
      contracts: [hourly2400],
      absences: [{ type: 'sick', startDate: '2026-12-14', endDate: '2026-12-20' }],
    },
    items: [
      ['sick_credit', 2400, 56_000],
      ['holiday_credit', 480, 11_200],
    ],
    gross: 67_200,
    difference: -7520,
    warnings: [hours(-7520)],
  },
  K2: {
    spec: {
      contracts: [hourly2400],
      absences: [
        { startDate: '2026-12-21', endDate: '2026-12-23', vacationHalfDays: 4 },
        { type: 'sick', startDate: '2026-12-22', endDate: '2026-12-22' },
      ],
    },
    items: [
      ['vacation_credit', 960, 22_400],
      ['sick_credit', 480, 11_200],
      ['holiday_credit', 480, 11_200],
    ],
    gross: 44_800,
    difference: -8480,
    warnings: [hours(-8480)],
  },
  K3: {
    spec: {
      contracts: [hourly2400],
      absences: [{ type: 'sick', startDate: '2026-11-01', endDate: '2026-12-31' }],
    },
    items: [['sick_credit', 4320, 100_800]],
    gross: 100_800,
    difference: -6080,
    warnings: [
      hours(-6080),
      { code: 'SICK_PAY_LIMIT_REACHED', details: { lastPaidDate: '2026-12-12' } },
    ],
  },
  K4: {
    spec: {
      contracts: [hourly2400],
      member: { employmentStart: '2026-11-20' },
      absences: [{ type: 'sick', startDate: '2026-12-14', endDate: '2026-12-18' }],
    },
    items: [
      ['sick_credit', 2400, 56_000],
      ['holiday_credit', 480, 11_200],
    ],
    gross: 67_200,
    difference: -7520,
    warnings: [
      hours(-7520),
      {
        code: 'SICK_IN_WAITING_PERIOD',
        details: { dates: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'] },
      },
    ],
  },
  MW1: {
    spec: { contracts: [{ hourlyRateCents: 1300 }], days: stdDays(['2026-12-02']) },
    items: [['base', 480, 10_400]],
    gross: 10_400,
    warnings: [{ code: 'BELOW_MINIMUM_WAGE', details: { rateCents: 1300, minimumCents: 1390 } }],
  },
  MW4: {
    spec: {
      contracts: [{ ...fixed, monthlySalaryCents: 100_000 }],
      days: stdDays(decWeekdays),
      absences: [{ startDate: '2026-12-24', endDate: '2026-12-31', vacationHalfDays: 10 }],
    },
    items: [
      ['salary', null, 100_000],
      ['vacation_credit', 2400, 0],
      ['holiday_credit', 480, 0],
    ],
    gross: 100_000,
    warnings: [{ code: 'BELOW_MINIMUM_WAGE', details: { rateCents: 543, minimumCents: 1390 } }],
  },
  Z1: { spec: {}, items: [], gross: 0, warnings: [] },
  Z2: {
    spec: { contracts: [fixed] },
    items: [
      ['salary', null, 300_000],
      ['holiday_credit', 480, 0],
    ],
    gross: 300_000,
    warnings: [hours(-9920)],
  },
};

describe('worked examples', () => {
  test.each(Object.entries(examples))('%s', (_id, example) => {
    const result = calculatePayroll(inputOf(example.spec));
    expect(result.lines).toHaveLength(1);
    const line = result.lines[0];
    if (!line) throw new Error('no line');
    expect(itemsOf(line)).toEqual(sorted(example.items));
    expect(line.grossCents).toBe(example.gross);
    expect(result.members[0]?.grossCents).toBe(example.gross);
    if (example.taxFree !== undefined) expect(line.taxFreeCents).toBe(example.taxFree);
    expect(line.warnings).toEqual(example.warnings ?? []);
    if (example.target !== undefined) expect(line.targetMinutes).toBe(example.target);
    if (example.counted !== undefined) expect(line.countedMinutes).toBe(example.counted);
    if (example.difference !== undefined) expect(line.differenceMinutes).toBe(example.difference);
  });

  test('HC items carry their contracts', () => {
    const line = calculatePayroll(inputOf(examples.HC?.spec ?? {})).lines[0];
    expect(line?.items.map((i) => [i.rateCents, i.contractId])).toEqual([
      [1400, 'c1'],
      [1500, 'c2'],
    ]);
  });

  test('F2 targets add up per segment', () => {
    const line = calculatePayroll(inputOf(examples.F2?.spec ?? {})).lines[0];
    expect(line?.targetMinutes).toBe(5032 + 5368);
  });

  test('V1 lists the credited dates', () => {
    const line = calculatePayroll(inputOf(examples.V1?.spec ?? {})).lines[0];
    expect(line?.credits.map((c) => [c.date, c.minutes, c.source])).toEqual([
      ['2026-12-07', 300, 'average'],
      ['2026-12-08', 330, 'shift'],
      ['2026-12-09', 300, 'average'],
      ['2026-12-10', 300, 'average'],
    ]);
  });

  test('M2 one minute over the cap warns', () => {
    const spec: Spec = {
      contracts: [{ type: 'minijob' }],
      days: [
        ...stdDays(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07']),
        day('2026-12-08', '10:00', '10:13', { shift: ['10:00', '10:13', 0] }),
      ],
    };
    const result = calculatePayroll(inputOf(spec));
    expect(result.lines[0]?.grossCents).toBe(60_325);
    expect(result.lines[0]?.warnings).toEqual([{ code: 'MINIJOB_CAP_EXCEEDED', details: null }]);
  });

  test.each([
    ['apprentice', { type: 'apprentice' as const }, undefined],
    ['minor', {}, '2010-05-01'],
  ])('MW1 exempt: %s', (_name, contract, birthDate) => {
    const spec: Spec = {
      contracts: [{ hourlyRateCents: 1300, ...contract }],
      days: stdDays(['2026-12-02']),
      member: { birthDate: birthDate ?? null },
    };
    expect(calculatePayroll(inputOf(spec)).lines[0]?.warnings).toEqual([]);
  });

  test('TS: two stores with an override', () => {
    const spec: Spec = {
      overrides: [{ storeId: 's2', validFrom: '2026-01-01', hourlyRateCents: 1700 }],
      member: { storeIds: ['s1', 's2'] },
      days: [
        std('2026-12-02'),
        day('2026-12-03', '10:00', '16:00', { shift: ['10:00', '16:00', 0], store: 's2' }),
      ],
    };
    const result = calculatePayroll(inputOf(spec));
    expect(result.lines.map((l) => [l.storeId, l.grossCents, l.home])).toEqual([
      ['s1', 12_000, true],
      ['s2', 10_200, false],
    ]);
    expect(result.members[0]).toMatchObject({ grossCents: 22_200, homeStoreId: 's1' });
  });

  test('M1: Minijob over the cap in two stores', () => {
    const spec: Spec = {
      contracts: [{ type: 'minijob', hourlyRateCents: 1400 }],
      overrides: [{ storeId: 's2', validFrom: '2026-01-01', hourlyRateCents: 1450 }],
      member: { storeIds: ['s1', 's2'] },
      days: [
        ...stdDays(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07']),
        day('2026-12-08', '10:00', '14:00', { shift: ['10:00', '14:00', 0], store: 's2' }),
      ],
    };
    const result = calculatePayroll(inputOf(spec));
    expect(result.lines.map((l) => [l.grossCents, l.warnings])).toEqual([
      [56_000, [{ code: 'MINIJOB_CAP_EXCEEDED', details: null }]],
      [5800, [{ code: 'MINIJOB_CAP_EXCEEDED', details: null }]],
    ]);
    expect(result.members[0]).toMatchObject({
      grossCents: 61_800,
      warnings: [
        { code: 'MINIJOB_CAP_EXCEEDED', details: { grossCents: 61_800, capCents: 60_300 } },
      ],
    });
  });
});

test('R1 for two members: totals are sums of lines, never re-rounded', () => {
  const spec: Spec = {
    contracts: [{ hourlyRateCents: 1531 }],
    days: [
      day('2026-12-02', '10:00', '10:30', { shift: ['10:00', '10:30', 0] }),
      day('2026-12-03', '10:00', '10:30', { shift: ['10:00', '10:30', 0] }),
      day('2026-12-02', '21:00', '21:30', { shift: ['21:00', '21:30', 0] }),
    ],
  };
  const second: Spec = {
    ...spec,
    days: (spec.days ?? []).map((d) => ({ ...d, options: { ...d.options, store: 's2' } })),
  };
  const result = calculatePayroll(
    inputOf(spec, [memberOf(spec, 'm1'), { ...memberOf(second, 'm2'), storeIds: ['s2'] }]),
  );
  const lineSum = result.lines.reduce((s, l) => s + l.grossCents, 0);
  expect(lineSum).toBe(4976);
  expect(result.members.reduce((s, m) => s + m.grossCents, 0)).toBe(4976);
});
