import { describe, expect, expectTypeOf, test } from 'vitest';
import {
  contractSchema,
  createContractRequestSchema,
  endpoints,
  platformBusinessSchema,
  auditQuerySchema,
  auditEntrySchema,
  vacationBelowMinimumDetailsSchema,
  type AuditEntry,
  type Contract,
  type ContractWarning,
  type PayOverride,
  type PayOverrideResult,
  type PutPayOverrideRequest,
  type SuspendBusinessRequest,
} from '../src/index.js';

const base = {
  type: 'full_time',
  validFrom: '2026-03-01',
  weeklyMinutes: 2400,
  workingDaysPerWeek: 5,
  extraHoursEnabled: false,
  vacationDaysPerYear: 24,
} as const;
const hourly = {
  ...base,
  payType: 'hourly',
  hourlyRateCents: 1500,
  monthlySalaryCents: null,
  extraHourlyRateCents: null,
} as const;
const fixed = {
  ...base,
  payType: 'fixed',
  hourlyRateCents: null,
  monthlySalaryCents: 300000,
  extraHourlyRateCents: null,
} as const;
const fixedPlus = {
  ...base,
  payType: 'fixed_plus_hourly',
  hourlyRateCents: null,
  monthlySalaryCents: 300000,
  extraHourlyRateCents: 1800,
  extraHoursEnabled: true,
} as const;

describe('createContractRequestSchema', () => {
  test('accepts valid contracts of every pay type', () => {
    for (const c of [hourly, fixed, fixedPlus]) {
      expect(createContractRequestSchema.safeParse(c).success).toBe(true);
    }
  });
  test('hourly needs a rate', () => {
    expect(
      createContractRequestSchema.safeParse({ ...hourly, hourlyRateCents: null }).success,
    ).toBe(false);
  });
  test('hourly cannot carry a salary', () => {
    expect(
      createContractRequestSchema.safeParse({ ...hourly, monthlySalaryCents: 1 }).success,
    ).toBe(false);
  });
  test('fixed needs a salary and no hourly rate', () => {
    expect(
      createContractRequestSchema.safeParse({ ...fixed, monthlySalaryCents: null }).success,
    ).toBe(false);
    expect(createContractRequestSchema.safeParse({ ...fixed, hourlyRateCents: 1 }).success).toBe(
      false,
    );
  });
  test('fixed cannot enable extra hours', () => {
    expect(
      createContractRequestSchema.safeParse({ ...fixed, extraHoursEnabled: true }).success,
    ).toBe(false);
  });
  test('fixed_plus_hourly with extra hours needs extra rate', () => {
    expect(
      createContractRequestSchema.safeParse({
        ...fixedPlus,
        extraHoursEnabled: true,
        extraHourlyRateCents: null,
      }).success,
    ).toBe(false);
    expect(
      createContractRequestSchema.safeParse({
        ...fixedPlus,
        extraHoursEnabled: false,
        extraHourlyRateCents: null,
      }).success,
    ).toBe(true);
  });
  test('fixed_plus_hourly needs a salary', () => {
    expect(
      createContractRequestSchema.safeParse({ ...fixedPlus, monthlySalaryCents: null }).success,
    ).toBe(false);
  });
  test('vacation days in half-day steps', () => {
    expect(
      createContractRequestSchema.safeParse({ ...hourly, vacationDaysPerYear: 20.3 }).success,
    ).toBe(false);
    expect(
      createContractRequestSchema.safeParse({ ...hourly, vacationDaysPerYear: 20.5 }).success,
    ).toBe(true);
    expect(
      createContractRequestSchema.safeParse({ ...hourly, vacationDaysPerYear: 60.5 }).success,
    ).toBe(false);
  });
  test('rejects out-of-range weekly minutes and working days', () => {
    expect(createContractRequestSchema.safeParse({ ...hourly, weeklyMinutes: 3601 }).success).toBe(
      false,
    );
    expect(
      createContractRequestSchema.safeParse({ ...hourly, workingDaysPerWeek: 7 }).success,
    ).toBe(false);
    expect(
      createContractRequestSchema.safeParse({ ...hourly, workingDaysPerWeek: 0 }).success,
    ).toBe(false);
  });
  test('rejects a timestamp as validFrom', () => {
    expect(
      createContractRequestSchema.safeParse({ ...hourly, validFrom: '2026-03-01T00:00:00Z' })
        .success,
    ).toBe(false);
  });
});

describe('exclusive pay type fields', () => {
  const rejects = (c: object): void => {
    expect(createContractRequestSchema.safeParse(c).success).toBe(false);
  };
  test('hourly rejects extra hours and extra rate', () => {
    rejects({ ...hourly, extraHoursEnabled: true, extraHourlyRateCents: 1800 });
    rejects({ ...hourly, extraHourlyRateCents: 1800 });
  });
  test('fixed rejects an extra rate', () => {
    rejects({ ...fixed, extraHourlyRateCents: 1800 });
  });
  test('fixed_plus_hourly rejects an hourly rate', () => {
    rejects({ ...fixedPlus, hourlyRateCents: 1500 });
  });
  test('fixed_plus_hourly without extra hours rejects an extra rate', () => {
    rejects({ ...fixedPlus, extraHoursEnabled: false, extraHourlyRateCents: 1800 });
  });
  test('fixed_plus_hourly salary message names the pay type', () => {
    const r = createContractRequestSchema.safeParse({ ...fixedPlus, monthlySalaryCents: null });
    expect(r.error?.issues[0]?.message).toContain('fixed plus hourly');
  });
});

describe('auditEntrySchema', () => {
  const entry = {
    id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
    storeId: null,
    actor: { userId: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c', name: 'Mia Schneider' },
    action: 'member.update',
    entityType: 'member',
    entityId: 'x',
    before: null,
    after: { a: 1 },
    reason: null,
    createdAt: '2026-03-01T10:00:00Z',
  };
  test('accepts null before/after', () => {
    expect(auditEntrySchema.safeParse(entry).success).toBe(true);
  });
  test('requires before and after keys', () => {
    const rest: Partial<typeof entry> = { ...entry };
    delete rest.before;
    expect(auditEntrySchema.safeParse(rest).success).toBe(false);
    expectTypeOf<AuditEntry>().toHaveProperty('before');
    expectTypeOf<{ before?: unknown }>().not.toEqualTypeOf<Pick<AuditEntry, 'before'>>();
  });
});

describe('contractSchema', () => {
  const ids = {
    id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
    memberId: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c',
  };
  test('allows null pay fields for callers without payroll view', () => {
    const r = contractSchema.safeParse({
      ...hourly,
      ...ids,
      hourlyRateCents: null,
      validTo: null,
      warnings: ['BELOW_MINIMUM_WAGE'],
    });
    expect(r.success).toBe(true);
  });
  test('drops warnings this client does not know and keeps known ones', () => {
    const parsed = contractSchema.parse({
      ...hourly,
      ...ids,
      validTo: null,
      warnings: ['MAX_DAILY_HOURS', 'MINIJOB_CAP_EXCEEDED'],
    });
    expect(parsed.warnings).toEqual(['MINIJOB_CAP_EXCEEDED']);
    expectTypeOf<Contract['warnings']>().toEqualTypeOf<ContractWarning[]>();
    expect(
      contractSchema.safeParse({ ...hourly, ...ids, validTo: null, warnings: [1] }).success,
    ).toBe(false);
  });
});

describe('audit and platform', () => {
  const ids = {
    id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
    memberId: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c',
  };
  test('audit query accepts a string limit', () => {
    expect(auditQuerySchema.parse({ limit: '20' }).limit).toBe(20);
  });
  test('platform business requires owners', () => {
    expect(platformBusinessSchema.safeParse({}).success).toBe(false);
  });
  test('platform owners keep a stored email the strict email check would refuse', () => {
    const business = {
      id: ids.id,
      displayName: 'Cafe Mitte',
      legalName: 'Cafe Mitte GmbH',
      status: 'active',
      createdAt: '2026-03-01T10:00:00+00:00',
      storeCount: 1,
      memberCount: 3,
      owners: [{ name: 'Mia Schneider', email: 'Mia..Schneider@example.com' }],
    };
    expect(platformBusinessSchema.parse(business).owners[0]?.email).toBe(
      'Mia..Schneider@example.com',
    );
  });
  test('pay override lookup wraps a missing override instead of answering null', () => {
    const response = endpoints.payOverrides.get.response;
    expect(response.parse({ payOverride: null })).toEqual({ payOverride: null });
    const override = {
      memberId: ids.memberId,
      storeId: ids.id,
      hourlyRateCents: 1600,
      validFrom: '2026-03-01',
    };
    expect(response.parse({ payOverride: override })).toEqual({ payOverride: override });
    expect(response.safeParse(null).success).toBe(false);
    expectTypeOf<PayOverrideResult>().toEqualTypeOf<{ payOverride: PayOverride | null }>();
  });
  test('vacation error details name the minimum', () => {
    expect(vacationBelowMinimumDetailsSchema.parse({ minimum: 20 })).toEqual({ minimum: 20 });
    expect(vacationBelowMinimumDetailsSchema.safeParse({}).success).toBe(false);
  });
  test('request body types are exported as inputs', () => {
    expectTypeOf<PutPayOverrideRequest>().toEqualTypeOf<{
      hourlyRateCents: number | null;
      validFrom: string;
    }>();
    expectTypeOf<SuspendBusinessRequest>().toEqualTypeOf<{ reason: string }>();
  });
  test('endpoints exist', () => {
    expect(endpoints.contracts.create.method).toBe('POST');
    expect(endpoints.platform.suspend.path).toBe('/v1/platform/businesses/:businessId/suspend');
    expect(endpoints.audit.list.method).toBe('GET');
    expect(endpoints.payOverrides.put.method).toBe('PUT');
  });
});

describe('workingWeekdays', () => {
  const three = { ...hourly, workingDaysPerWeek: 3 };
  test('defaults to null', () => {
    expect(createContractRequestSchema.parse(hourly).workingWeekdays).toBeNull();
  });
  test('must be unique and match workingDaysPerWeek', () => {
    const ok = (workingWeekdays: number[]) =>
      createContractRequestSchema.safeParse({ ...three, workingWeekdays }).success;
    expect(ok([5, 6, 7])).toBe(true);
    expect(ok([5, 5, 6])).toBe(false);
    expect(ok([1, 2])).toBe(false);
  });
});
