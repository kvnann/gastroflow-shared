import { describe, expect, test } from 'vitest';
import {
  contractSchema,
  createContractRequestSchema,
  endpoints,
  platformBusinessSchema,
  auditQuerySchema,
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
  test('rejects unknown warnings', () => {
    expect(
      contractSchema.safeParse({ ...hourly, ...ids, validTo: null, warnings: ['X'] }).success,
    ).toBe(false);
  });
});

describe('audit and platform', () => {
  test('audit query accepts a string limit', () => {
    expect(auditQuerySchema.parse({ limit: '20' }).limit).toBe(20);
  });
  test('platform business requires owners', () => {
    expect(platformBusinessSchema.safeParse({}).success).toBe(false);
  });
  test('endpoints exist', () => {
    expect(endpoints.contracts.create.method).toBe('POST');
    expect(endpoints.platform.suspend.path).toBe('/v1/platform/businesses/:businessId/suspend');
    expect(endpoints.audit.list.method).toBe('GET');
    expect(endpoints.payOverrides.put.method).toBe('PUT');
  });
});
