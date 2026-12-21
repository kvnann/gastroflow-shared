import { surchargePresets } from '@kvnann/gastroflow-domain';
import { describe, expect, test } from 'vitest';
import {
  allEndpoints,
  apiErrorSchema,
  defaultWageTypeMappings,
  endpoints,
  payComponentSchema,
  payrollDatevNotConfiguredDetailsSchema,
  payrollLineSchema,
  payrollMonthNotLockedDetailsSchema,
  payrollRunSchema,
  payrollSettingsSchema,
  putPayrollSettingsRequestSchema,
  putPersonnelNumbersRequestSchema,
  surchargeRuleSchema,
  type EndpointDef,
} from '../src/index.js';

const id = (n: number): string => `0190a1b2-c3d4-7e5f-8a9b-${String(n).padStart(12, '0')}`;

const night = {
  kind: 'night',
  basisPoints: 2500,
  startTime: '20:00',
  endTime: '06:00',
  monthDay: null,
  carryUntil: null,
  onlyIfStartedBeforeMidnight: false,
};

describe('surcharge rules', () => {
  test.each([
    ['special_day without monthDay', { ...night, kind: 'special_day', endTime: '00:00' }],
    ['night with monthDay', { ...night, monthDay: '12-24' }],
    ['sunday 14:00-10:00', { ...night, kind: 'sunday', startTime: '14:00', endTime: '10:00' }],
    ['carryUntil on night', { ...night, carryUntil: '04:00' }],
    ['basis points 0', { ...night, basisPoints: 0 }],
    ['basis points 30001', { ...night, basisPoints: 30001 }],
    [
      'start-before-midnight on sunday',
      { ...night, kind: 'sunday', endTime: '00:00', onlyIfStartedBeforeMidnight: true },
    ],
  ])('rejects %s', (_name, rule) => {
    expect(surchargeRuleSchema.safeParse(rule).success).toBe(false);
  });

  test('accepts sunday until midnight and every preset', () => {
    expect(
      surchargeRuleSchema.safeParse({
        ...night,
        kind: 'sunday',
        startTime: '14:00',
        endTime: '00:00',
      }).success,
    ).toBe(true);
    for (const preset of surchargePresets('DE', '2026-12-01')) {
      expect(surchargeRuleSchema.safeParse(preset).success, JSON.stringify(preset)).toBe(true);
    }
  });
});

const item = (amountCents: number, taxFreeCents: number | null = null) => ({
  component: 'base',
  componentKey: 'base',
  minutes: 90,
  rateCents: 1531,
  basisPoints: null,
  amountCents,
  taxFreeCents,
  contractId: null,
});

const line = (items: unknown[], grossCents: number, extra: Record<string, unknown> = {}) => ({
  memberId: id(1),
  storeId: id(2),
  home: true,
  employmentType: 'part_time',
  payType: 'hourly',
  plannedMinutes: 120,
  workedMinutes: 120,
  paidMinutes: 120,
  plannedPaidMinutes: 120,
  approvedUnplannedMinutes: 0,
  pendingUnplannedMinutes: 0,
  surchargeMinutes: { night: 30, sunday: 0, holiday: 0, special_day: 0 },
  creditMinutes: { vacation: 0, sick: 0, holiday: 0, other_paid: 0 },
  credits: [],
  targetMinutes: null,
  countedMinutes: null,
  differenceMinutes: null,
  items,
  grossCents,
  taxFreeCents: 0,
  warnings: [],
  member: { firstName: 'A', lastName: 'B', personnelNumber: null },
  ...extra,
});

describe('payroll lines', () => {
  const r1 = [
    item(2297),
    {
      ...item(191),
      component: 'surcharge',
      componentKey: 'surcharge:night:2500',
      minutes: 30,
      basisPoints: 2500,
    },
  ];

  test('gross must be the sum of the items (R1)', () => {
    expect(payrollLineSchema.safeParse(line(r1, 2488)).success).toBe(true);
    expect(payrollLineSchema.safeParse(line(r1, 2489)).success).toBe(false);
    expect(payrollLineSchema.safeParse(line(r1, 2487)).success).toBe(false);
  });

  test('tax-free must be the sum of the items', () => {
    const items = [item(100, 40), item(50, null)];
    expect(payrollLineSchema.safeParse(line(items, 150, { taxFreeCents: 40 })).success).toBe(true);
    expect(payrollLineSchema.safeParse(line(items, 150, { taxFreeCents: 41 })).success).toBe(false);
  });

  test('unknown warning codes are dropped', () => {
    const parsed = payrollLineSchema.parse(
      line([], 0, {
        warnings: [
          { code: 'OPEN_ENTRY', details: { dates: ['2026-12-01'] } },
          { code: 'SOMETHING_NEW', details: null },
        ],
      }),
    );
    expect(parsed.warnings).toEqual([{ code: 'OPEN_ENTRY', details: { dates: ['2026-12-01'] } }]);
  });
});

describe('payroll runs', () => {
  const run = {
    id: id(3),
    storeId: id(2),
    month: '2026-12',
    status: 'draft',
    version: 1,
    stale: false,
    surchargeRulesSet: true,
    calculatedAt: '2027-01-02T10:00:00+01:00',
    calculatedBy: { memberId: id(1), name: 'A B' },
    finalizedAt: null,
    finalizedBy: null,
    supersedesRunId: null,
    supersededByRunId: null,
    lineCount: 1,
    warningCount: 0,
    totals: { grossCents: 1, paidMinutes: 1, creditMinutes: 0, surchargeCents: 0, taxFreeCents: 0 },
    retainUntil: '2037-12-31',
  };

  test('an unknown status fails loudly', () => {
    expect(payrollRunSchema.safeParse(run).success).toBe(true);
    expect(payrollRunSchema.safeParse({ ...run, status: 'archived' }).success).toBe(false);
  });
});

describe('settings', () => {
  const settings = {
    datevConsultantNumber: 12345,
    datevClientNumber: 1,
    wageTypes: [{ componentKey: 'base', wageType: 1000, transfer: 'hours' }],
    confirmedAt: null,
    version: 0,
  };
  const wage = (wageType: number) => ({
    ...settings,
    wageTypes: [{ componentKey: 'base', wageType, transfer: 'hours' }],
  });

  test.each([
    ['wage type 0', wage(0)],
    ['wage type 10000', wage(10000)],
    ['client number 100000', { ...settings, datevClientNumber: 100000 }],
    ['duplicate keys', { ...settings, wageTypes: [...settings.wageTypes, ...settings.wageTypes] }],
    [
      'salary as hours',
      { ...settings, wageTypes: [{ componentKey: 'salary', wageType: 2000, transfer: 'hours' }] },
    ],
  ])('rejects %s', (_name, value) => {
    expect(payrollSettingsSchema.safeParse(value).success).toBe(false);
    expect(
      putPayrollSettingsRequestSchema.safeParse({ ...value, confirmedAt: undefined }).success,
    ).toBe(false);
  });

  test('accepts valid settings', () => {
    expect(payrollSettingsSchema.safeParse(settings).success).toBe(true);
  });

  test('default mappings cover every component and every preset', () => {
    const keys = defaultWageTypeMappings.map((m) => m.componentKey).sort();
    const expected = [
      ...payComponentSchema.options.filter((c) => c !== 'surcharge'),
      ...surchargePresets('DE', '2026-12-01').map(
        (r) => `surcharge:${r.kind}:${String(r.basisPoints)}`,
      ),
    ];
    expect(keys).toEqual([...new Set(expected)].sort());
    expect(Object.isFrozen(defaultWageTypeMappings)).toBe(true);
    expect(defaultWageTypeMappings.every((m) => Object.isFrozen(m))).toBe(true);
    expect(
      payrollSettingsSchema.safeParse({ ...settings, wageTypes: defaultWageTypeMappings }).success,
    ).toBe(true);
  });
});

describe('personnel numbers', () => {
  test.each([
    [
      'duplicates',
      [
        { memberId: id(1), personnelNumber: 7 },
        { memberId: id(2), personnelNumber: 7 },
      ],
    ],
    ['zero', [{ memberId: id(1), personnelNumber: 0 }]],
  ])('rejects %s', (_name, numbers) => {
    expect(putPersonnelNumbersRequestSchema.safeParse({ numbers }).success).toBe(false);
  });

  test('several unset numbers are fine', () => {
    const numbers = [
      { memberId: id(1), personnelNumber: null },
      { memberId: id(2), personnelNumber: null },
    ];
    expect(putPersonnelNumbersRequestSchema.safeParse({ numbers }).success).toBe(true);
  });
});

describe('endpoints and errors', () => {
  const payroll: EndpointDef[] = [
    ...allEndpoints(endpoints.surchargeRules),
    ...allEndpoints(endpoints.payrollRuns),
    ...allEndpoints(endpoints.payrollExports),
    ...allEndpoints(endpoints.payrollSummary),
    ...allEndpoints(endpoints.payrollSettings),
    ...allEndpoints(endpoints.payrollPersonnelNumbers),
  ];

  test('no money in paths or queries', () => {
    expect(payroll).toHaveLength(14);
    for (const e of payroll) {
      expect(e.path).not.toMatch(/cents/i);
      const keys = [...Object.keys(e.params?.shape ?? {}), ...Object.keys(e.query?.shape ?? {})];
      expect(keys.filter((k) => k.endsWith('Cents'))).toEqual([]);
      expect(e.auth).toBe('user');
    }
  });

  test.each([
    'PAYROLL_MONTH_NOT_LOCKED',
    'PAYROLL_RUN_NOT_DRAFT',
    'PAYROLL_RUN_NOT_FINAL',
    'PAYROLL_INPUTS_CHANGED',
    'PAYROLL_RULES_MISSING',
    'PAYROLL_DATEV_NOT_CONFIGURED',
    'PAYROLL_PERSONNEL_NUMBER_MISSING',
    'PAYROLL_WAGE_TYPE_MISSING',
    'PERSONNEL_NUMBER_TAKEN',
  ])('error code %s parses', (code) => {
    expect(apiErrorSchema.parse({ code, message: 'x' }).code).toBe(code);
  });

  test('error details', () => {
    expect(
      payrollMonthNotLockedDetailsSchema.safeParse({ lockDueAt: '2027-01-01T00:00:00+01:00' })
        .success,
    ).toBe(true);
    expect(
      payrollDatevNotConfiguredDetailsSchema.safeParse({
        missing: ['consultantNumber', 'confirmation'],
      }).success,
    ).toBe(true);
    expect(payrollDatevNotConfiguredDetailsSchema.safeParse({ missing: ['x'] }).success).toBe(
      false,
    );
  });
});
