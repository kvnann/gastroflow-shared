import { describe, expect, test } from 'vitest';
import {
  dateRangeQuerySchema,
  defaultSchedulingSettings,
  endpoints,
  putSchedulingSettingsRequestSchema,
  putStaffingExceptionRequestSchema,
  replaceStaffingRequirementsRequestSchema,
  shiftTimeSchema,
  weekdaySchema,
} from '../src/index.js';

const settings = {
  openingHours: [{ weekday: 1, opens: '10:00', closes: '22:00' }],
  minShiftMinutes: 240,
  maxShiftMinutes: 645,
  restMinutes: 660,
  claimMode: 'approval',
  version: 0,
};
const window = (start: string, end: string) => ({
  startTime: start,
  endTime: end,
  headcount: 2,
  description: null,
});
const w = (weekday: number, start: string, end: string) => ({ weekday, ...window(start, end) });

describe('scheduling settings', () => {
  test.each([
    [599, false],
    [600, true],
    [660, true],
    [661, false],
  ])('rest %i -> %s', (restMinutes, ok) => {
    expect(putSchedulingSettingsRequestSchema.safeParse({ ...settings, restMinutes }).success).toBe(
      ok,
    );
  });
  test('max shift below min rejected', () => {
    expect(
      putSchedulingSettingsRequestSchema.safeParse({
        ...settings,
        minShiftMinutes: 300,
        maxShiftMinutes: 240,
      }).success,
    ).toBe(false);
  });
  test('bounds of shift lengths', () => {
    const parse = (patch: object) =>
      putSchedulingSettingsRequestSchema.safeParse({ ...settings, ...patch }).success;
    expect(parse({ minShiftMinutes: 59 })).toBe(false);
    expect(parse({ minShiftMinutes: 481 })).toBe(false);
    expect(parse({ maxShiftMinutes: 646 })).toBe(false);
    expect(parse({ maxShiftMinutes: 119, minShiftMinutes: 60 })).toBe(false);
    expect(parse({ claimMode: 'instant' })).toBe(true);
    expect(parse({ claimMode: 'x' })).toBe(false);
  });
  test('defaults', () => {
    expect(defaultSchedulingSettings).toEqual({
      openingHours: [],
      minShiftMinutes: 240,
      maxShiftMinutes: 645,
      restMinutes: 660,
      claimMode: 'approval',
      version: 0,
    });
  });
  test('weekday and opening hours', () => {
    expect(weekdaySchema.safeParse(0).success).toBe(false);
    expect(weekdaySchema.safeParse(7).success).toBe(true);
    const hours = Array.from({ length: 15 }, () => ({
      weekday: 1,
      opens: '10:00',
      closes: '12:00',
    }));
    expect(
      putSchedulingSettingsRequestSchema.safeParse({ ...settings, openingHours: hours }).success,
    ).toBe(false);
  });
  test('times on a 5-minute grid', () => {
    expect(shiftTimeSchema.safeParse('09:07').success).toBe(false);
    expect(shiftTimeSchema.safeParse('09:05').success).toBe(true);
  });
});

describe('staffing', () => {
  test('overlapping windows on one weekday rejected', () => {
    expect(
      replaceStaffingRequirementsRequestSchema.safeParse({
        items: [w(1, '10:00', '14:00'), w(1, '13:00', '18:00')],
      }).success,
    ).toBe(false);
    expect(
      replaceStaffingRequirementsRequestSchema.safeParse({
        items: [w(1, '10:00', '14:00'), w(2, '13:00', '18:00')],
      }).success,
    ).toBe(true);
    expect(
      replaceStaffingRequirementsRequestSchema.safeParse({
        items: [w(1, '10:00', '14:00'), w(1, '14:00', '18:00')],
      }).success,
    ).toBe(true);
  });
  test('window across midnight', () => {
    expect(
      replaceStaffingRequirementsRequestSchema.safeParse({
        items: [w(5, '22:00', '02:00'), w(5, '01:00', '03:00')],
      }).success,
    ).toBe(false);
  });
  test('window start and end differ, headcount 1-50', () => {
    const parse = (patch: object) =>
      replaceStaffingRequirementsRequestSchema.safeParse({
        items: [{ ...w(1, '10:00', '14:00'), ...patch }],
      }).success;
    expect(parse({ endTime: '10:00' })).toBe(false);
    expect(parse({ headcount: 0 })).toBe(false);
    expect(parse({ headcount: 51 })).toBe(false);
    expect(parse({ description: '' })).toBe(false);
  });
  test('closed exception has no windows', () => {
    expect(
      putStaffingExceptionRequestSchema.safeParse({
        mode: 'closed',
        items: [window('10:00', '12:00')],
        note: null,
      }).success,
    ).toBe(false);
    expect(
      putStaffingExceptionRequestSchema.safeParse({ mode: 'closed', items: [], note: null })
        .success,
    ).toBe(true);
  });
  test('replace exception rejects overlaps', () => {
    expect(
      putStaffingExceptionRequestSchema.safeParse({
        mode: 'replace',
        items: [window('10:00', '14:00'), window('13:00', '16:00')],
        note: 'x',
      }).success,
    ).toBe(false);
  });
});

describe('date range query', () => {
  test('range of 366 days max', () => {
    expect(
      dateRangeQuerySchema(366).safeParse({ from: '2026-01-01', to: '2027-01-01' }).success,
    ).toBe(true);
    expect(
      dateRangeQuerySchema(366).safeParse({ from: '2026-01-01', to: '2027-01-02' }).success,
    ).toBe(false);
    expect(
      dateRangeQuerySchema(366).safeParse({ from: '2026-01-02', to: '2026-01-01' }).success,
    ).toBe(false);
  });
});

describe('scheduling endpoints', () => {
  test('paths', () => {
    const s = '/v1/businesses/:businessId/stores/:storeId';
    expect(endpoints.schedulingSettings.get.path).toBe(`${s}/scheduling-settings`);
    expect(endpoints.schedulingSettings.put.method).toBe('PUT');
    expect(endpoints.staffingRequirements.replace.path).toBe(`${s}/staffing-requirements`);
    expect(endpoints.staffingExceptions.put.path).toBe(`${s}/staffing-exceptions/:date`);
    expect(endpoints.staffingExceptions.remove.method).toBe('DELETE');
  });
});
