import { describe, expect, test } from 'vitest';
import {
  absenceListQuerySchema,
  absenceListSchema,
  absenceSchema,
  absenceWriteResultSchema,
  createVacationAdjustmentRequestSchema,
  endpoints,
  publicHolidayQuerySchema,
  vacationDaysSchema,
  vacationSettingsSchema,
} from '../src/index.js';

const id = '0190b3a0-7c1e-7d2a-8f4b-1a2b3c4d5e6f';
const absence = {
  id,
  memberId: id,
  member: { firstName: 'Mia', lastName: 'Schneider' },
  storeId: id,
  type: 'vacation',
  status: 'approved',
  source: 'manager',
  from: '2027-01-04',
  to: '2027-01-08',
  paid: true,
  vacationDays: 5,
  note: null,
  decisionReason: null,
  decidedAt: '2026-12-14T08:00:00Z',
  decidedBy: { memberId: id, name: 'Jan Weber' },
  createdAt: '2026-12-14T08:00:00Z',
  version: 1,
};

describe('vacation values', () => {
  test('days are multiples of one half', () => {
    expect(vacationDaysSchema.safeParse(2.5).success).toBe(true);
    expect(vacationDaysSchema.safeParse(2.3).success).toBe(false);
  });
  test('adjustment of zero days fails', () => {
    const body = { year: 2027, days: 0, reason: 'x' };
    expect(createVacationAdjustmentRequestSchema.safeParse(body).success).toBe(false);
    expect(createVacationAdjustmentRequestSchema.safeParse({ ...body, days: -1.5 }).success).toBe(
      true,
    );
  });
  test('carry-over deadline is a real month and day', () => {
    const ok = (carryOverUntil: string | null) =>
      vacationSettingsSchema.safeParse({ carryOverUntil, version: 0 }).success;
    expect(ok('03-31')).toBe(true);
    expect(ok(null)).toBe(true);
    for (const bad of ['02-30', '02-29', '13-01', '04-31']) expect(ok(bad)).toBe(false);
  });
});

describe('absences', () => {
  test('type may be null', () => {
    expect(absenceSchema.parse({ ...absence, type: null }).type).toBeNull();
  });
  test('lists drop unknown statuses', () => {
    const list = absenceListSchema.parse([absence, { ...absence, status: 'archived' }]);
    expect(list).toHaveLength(1);
  });
  test('write result drops unknown warnings', () => {
    const result = absenceWriteResultSchema.parse({
      absence,
      warnings: ['BALANCE_NEGATIVE', 'FUTURE'],
    });
    expect(result.warnings).toEqual(['BALANCE_NEGATIVE']);
  });
  test('list query is bounded to 92 days', () => {
    expect(absenceListQuerySchema.safeParse({ from: '2027-01-01', to: '2027-03-31' }).success).toBe(
      true,
    );
    expect(absenceListQuerySchema.safeParse({ from: '2027-01-01', to: '2027-04-30' }).success).toBe(
      false,
    );
    expect(
      absenceListQuerySchema.safeParse({
        from: '2027-01-01',
        to: '2027-01-31',
        status: 'requested',
      }).success,
    ).toBe(true);
  });
  test('holiday query coerces the year from a string', () => {
    expect(publicHolidayQuerySchema.parse({ region: 'DE-BE', year: '2026' }).year).toBe(2026);
    expect(publicHolidayQuerySchema.safeParse({ region: 'DE-BE', year: '2100' }).success).toBe(
      false,
    );
  });
  test('endpoints', () => {
    expect(endpoints.absences.approve.path).toBe(
      '/v1/businesses/:businessId/stores/:storeId/absences/:absenceId/approve',
    );
    expect(endpoints.publicHolidays.list.path).toBe('/v1/public-holidays');
  });
});
