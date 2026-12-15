import { holidayRegions } from '@kvnann/gastroflow-domain';
import { describe, expect, test } from 'vitest';
import {
  apiErrorSchema,
  availabilityDaySchema,
  availabilityPeriodSchema,
  createAvailabilityRequestSchema,
  endpoints,
  regions,
  submitAvailabilityRequestSchema,
  updateAvailabilityRequestSchema,
} from '../src/index.js';

describe('availability period', () => {
  test('four whole weeks pass', () => {
    expect(
      availabilityPeriodSchema.safeParse({ from: '2027-01-04', to: '2027-01-31' }).success,
    ).toBe(true);
  });
  test('Tuesday start, Saturday end and seven weeks fail', () => {
    expect(
      availabilityPeriodSchema.safeParse({ from: '2027-01-05', to: '2027-01-31' }).success,
    ).toBe(false);
    expect(
      availabilityPeriodSchema.safeParse({ from: '2027-01-04', to: '2027-01-30' }).success,
    ).toBe(false);
    expect(
      availabilityPeriodSchema.safeParse({ from: '2027-01-04', to: '2027-02-21' }).success,
    ).toBe(false);
  });
  test('create allows a deadline after the period starts', () => {
    const body = {
      from: '2027-01-04',
      to: '2027-01-10',
      deadline: '2027-01-08T10:00:00Z',
      note: null,
    };
    expect(createAvailabilityRequestSchema.safeParse(body).success).toBe(true);
    expect(createAvailabilityRequestSchema.safeParse({ ...body, to: '2027-01-09' }).success).toBe(
      false,
    );
  });
  test('update needs a change besides the version', () => {
    expect(updateAvailabilityRequestSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(updateAvailabilityRequestSchema.safeParse({ version: 1, note: null }).success).toBe(
      true,
    );
  });
});

describe('availability day', () => {
  const date = '2027-01-04';
  test('whole day and night ranges pass', () => {
    expect(availabilityDaySchema.safeParse({ kind: 'available', date, ranges: [] }).success).toBe(
      true,
    );
    expect(
      availabilityDaySchema.safeParse({
        kind: 'available',
        date,
        ranges: [{ startTime: '22:00', endTime: '02:00' }],
      }).success,
    ).toBe(true);
  });
  test('overlapping ranges, equal times and more than three ranges fail', () => {
    const range = (startTime: string, endTime: string) => ({ startTime, endTime });
    const day = (ranges: unknown[]) =>
      availabilityDaySchema.safeParse({ kind: 'available', date, ranges });
    expect(day([range('10:00', '14:00'), range('13:00', '18:00')]).success).toBe(false);
    expect(day([range('10:00', '10:00')]).success).toBe(false);
    expect(
      day([
        range('06:00', '07:00'),
        range('08:00', '09:00'),
        range('10:00', '11:00'),
        range('12:00', '13:00'),
      ]).success,
    ).toBe(false);
  });
  test('other kinds carry no ranges', () => {
    const parsed = availabilityDaySchema.parse({ kind: 'vacation', date, ranges: [] });
    expect(parsed).toEqual({ kind: 'vacation', date });
    expect('ranges' in parsed).toBe(false);
  });
  test('submit allows at most 42 distinct days', () => {
    const days = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        kind: 'unavailable',
        date: `2027-01-${String(i + 1).padStart(2, '0')}`,
      }));
    expect(submitAvailabilityRequestSchema.safeParse({ days: days(7), note: null }).success).toBe(
      true,
    );
    expect(
      submitAvailabilityRequestSchema.safeParse({
        days: [...days(1), ...days(1)],
        note: null,
      }).success,
    ).toBe(false);
  });
});

describe('regions and errors', () => {
  test('regions equal the domain list', () => {
    expect(regions).toEqual(holidayRegions);
  });
  test('new error codes parse', () => {
    for (const code of [
      'AVAILABILITY_REQUEST_CLOSED',
      'AVAILABILITY_REQUEST_OPEN',
      'AVAILABILITY_PERIOD_OVERLAP',
      'ABSENCE_OVERLAP',
      'ABSENCE_NOT_PENDING',
      'ABSENCE_EMPTY',
      'VACATION_BALANCE_EXCEEDED',
      'MEMBER_ABSENT',
      'SCHEDULE_RUN_ACTIVE',
      'PLAN_ALREADY_PUBLISHED',
      'SCHEDULER_UNAVAILABLE',
    ]) {
      expect(apiErrorSchema.parse({ code, message: 'x' }).code).toBe(code);
    }
  });
  test('endpoints', () => {
    expect(endpoints.availabilityRequests.close.path).toBe(
      '/v1/businesses/:businessId/stores/:storeId/availability-requests/:requestId/close',
    );
    expect(endpoints.me.submitAvailability.method).toBe('PUT');
  });
});

test('submitting availability accepts an optional version', () => {
  const base = { days: [], note: null };
  expect(submitAvailabilityRequestSchema.safeParse(base).success).toBe(true);
  expect(submitAvailabilityRequestSchema.safeParse({ ...base, version: 3 }).success).toBe(true);
  expect(submitAvailabilityRequestSchema.safeParse({ ...base, version: 0 }).success).toBe(false);
});
