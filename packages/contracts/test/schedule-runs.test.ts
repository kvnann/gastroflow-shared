import { describe, expect, test } from 'vitest';
import {
  createScheduleRunRequestSchema,
  endpoints,
  planViewSchema,
  putStaffingExceptionRequestSchema,
  realtimeEvents,
  rosterEntrySchema,
  scheduleRunSchema,
  scheduleRunUpdatedEventSchema,
} from '../src/index.js';

const id = '0190b3a0-7c1e-7d2a-8f4b-1a2b3c4d5e6f';
const run = {
  id,
  storeId: id,
  availabilityRequestId: id,
  from: '2027-01-04',
  to: '2027-01-10',
  status: 'running',
  progress: { phase: 'solving', percent: 40 },
  options: { availabilityRequestId: id, replaceDraftShifts: true, overtimeMinutesPerWeek: 120 },
  summary: null,
  errorCode: null,
  requestedBy: { memberId: id, name: 'Jan Weber' },
  createdAt: '2026-12-14T08:00:00Z',
  finishedAt: null,
};

describe('schedule runs', () => {
  test('overtime is 0 to 600 in steps of 15', () => {
    const ok = (overtimeMinutesPerWeek: number) =>
      createScheduleRunRequestSchema.safeParse({
        availabilityRequestId: id,
        replaceDraftShifts: false,
        overtimeMinutesPerWeek,
      }).success;
    expect(ok(600)).toBe(true);
    expect(ok(610)).toBe(false);
    expect(ok(20)).toBe(false);
  });
  test('an unknown error code reads as null', () => {
    expect(scheduleRunSchema.parse({ ...run, errorCode: 'FUTURE_CODE' }).errorCode).toBeNull();
    expect(scheduleRunSchema.parse({ ...run, errorCode: 'EXPIRED' }).errorCode).toBe('EXPIRED');
  });
  test('realtime event', () => {
    expect(realtimeEvents.scheduleRunUpdated).toBe('schedule.run');
    const event = {
      businessId: id,
      storeId: id,
      run: {
        id,
        status: 'queued',
        progress: null,
        from: run.from,
        to: run.to,
        errorCode: null,
      },
    };
    expect(scheduleRunUpdatedEventSchema.safeParse(event).success).toBe(true);
  });
  test('endpoints', () => {
    expect(endpoints.scheduleRuns.create.path).toBe(
      '/v1/businesses/:businessId/stores/:storeId/schedule-runs',
    );
    expect(endpoints.scheduleRuns.cancel.method).toBe('POST');
  });
});

describe('carried items', () => {
  const planView = {
    from: '2027-01-04',
    to: '2027-01-10',
    timezone: 'Europe/Berlin',
    today: '2027-01-04',
    restMinutes: 660,
    canEdit: true,
    plans: [],
    shifts: [],
    roster: [],
    externalShifts: [],
  };
  test('plan view always carries activeRun', () => {
    expect(planViewSchema.safeParse(planView).success).toBe(false);
    expect(planViewSchema.safeParse({ ...planView, activeRun: null }).success).toBe(true);
    expect(
      planViewSchema.safeParse({
        ...planView,
        activeRun: { id, status: 'queued', progress: null, from: run.from, to: run.to },
      }).success,
    ).toBe(true);
  });
  test('unknown roster roles read as worker', () => {
    const entry = {
      memberId: id,
      firstName: 'Mia',
      lastName: 'Schneider',
      role: 'auditor',
      active: true,
      birthDate: null,
    };
    expect(rosterEntrySchema.parse(entry).role).toBe('worker');
  });
  test('staffing exception note must not be empty', () => {
    const body = { mode: 'closed', items: [], note: '' };
    expect(putStaffingExceptionRequestSchema.safeParse(body).success).toBe(false);
    expect(putStaffingExceptionRequestSchema.safeParse({ ...body, note: null }).success).toBe(true);
  });
});
