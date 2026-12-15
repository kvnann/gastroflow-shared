import { describe, expect, test } from 'vitest';
import {
  apiErrorSchema,
  auditActions,
  claimListQuerySchema,
  createShiftRequestSchema,
  endpoints,
  laborRuleViolationDetailsSchema,
  openShiftListSchema,
  openShiftsQuerySchema,
  planHasViolationsDetailsSchema,
  planViewQuerySchema,
  publishPlansRequestSchema,
  rejectClaimRequestSchema,
  shiftClaimSchema,
  updateShiftRequestSchema,
  versionConflictDetailsSchema,
} from '../src/index.js';

const id = '0190b3a0-7c1e-7d2a-8f4b-1a2b3c4d5e6f';
const id2 = '0190b3a0-7c1e-7d2a-8f4b-1a2b3c4d5e70';
const shift = {
  date: '2026-12-14',
  startTime: '09:00',
  endTime: '17:00',
  plannedBreakMinutes: 30,
  description: null,
  assigneeMemberId: null,
};
const v = (code: string) => ({
  code,
  severity: 'hard',
  limit: 660,
  actual: 600,
  conflictingShiftId: null,
});
const fullShift = {
  id,
  storeId: id,
  planId: id,
  date: '2026-12-14',
  startTime: '09:00',
  endTime: '17:00',
  plannedBreakMinutes: 30,
  description: null,
  assigneeMemberId: null,
  startsAt: '2026-12-14T08:00:00Z',
  endsAt: '2026-12-14T16:00:00Z',
  version: 1,
  published: true,
  pendingClaimCount: 0,
  violations: [],
};

describe('shift requests', () => {
  test('equal start and end rejected', () => {
    expect(
      createShiftRequestSchema.safeParse({ ...shift, startTime: '09:00', endTime: '09:00' })
        .success,
    ).toBe(false);
  });
  test('break must be shorter than the span', () => {
    expect(
      createShiftRequestSchema.safeParse({
        ...shift,
        startTime: '22:00',
        endTime: '01:00',
        plannedBreakMinutes: 180,
      }).success,
    ).toBe(false);
    expect(
      createShiftRequestSchema.safeParse({
        ...shift,
        startTime: '22:00',
        endTime: '01:00',
        plannedBreakMinutes: 30,
      }).success,
    ).toBe(true);
  });
  test('update needs a version and a change', () => {
    expect(updateShiftRequestSchema.safeParse({ startTime: '10:00' }).success).toBe(false);
    expect(updateShiftRequestSchema.safeParse({ version: 3 }).success).toBe(false);
    expect(updateShiftRequestSchema.safeParse({ version: 3, assigneeMemberId: null }).success).toBe(
      true,
    );
    expect(
      updateShiftRequestSchema.safeParse({ version: 3, startTime: '10:00', endTime: '10:00' })
        .success,
    ).toBe(false);
  });
});

describe('queries', () => {
  test.each([
    ['2026-12-14', '2027-01-24', true],
    ['2026-12-14', '2027-01-25', false],
  ])('plan range %s..%s', (from, to, ok) => {
    expect(planViewQuerySchema.safeParse({ from, to }).success).toBe(ok);
  });
  test('open shifts range is optional but bounded', () => {
    expect(openShiftsQuerySchema.safeParse({}).success).toBe(true);
    expect(openShiftsQuerySchema.safeParse({ from: '2026-12-14', to: '2027-01-25' }).success).toBe(
      false,
    );
  });
  test('claim list defaults to pending', () => {
    expect(claimListQuerySchema.parse({}).status).toBe('pending');
    expect(claimListQuerySchema.safeParse({ status: 'withdrawn' }).success).toBe(true);
    expect(claimListQuerySchema.safeParse({ status: 'x' }).success).toBe(false);
  });
  test('remove takes a version from the query string', () => {
    expect(endpoints.shifts.remove.query.parse({ version: '3' }).version).toBe(3);
    expect(endpoints.shifts.remove.query.safeParse({ version: '0' }).success).toBe(false);
  });
});

describe('violations and errors', () => {
  test('unknown violation codes are dropped', () => {
    expect(laborRuleViolationDetailsSchema.parse([v('REST_PERIOD'), v('FUTURE_RULE')])).toEqual([
      v('REST_PERIOD'),
    ]);
  });
  test('detail schemas', () => {
    expect(versionConflictDetailsSchema.parse({ currentVersion: null })).toEqual({
      currentVersion: null,
    });
    expect(planHasViolationsDetailsSchema.safeParse({ shiftIds: [id] }).success).toBe(true);
  });
  test('new error codes are known', () => {
    for (const code of [
      'LABOR_RULE_VIOLATION',
      'VERSION_CONFLICT',
      'SHIFT_DAY_LOCKED',
      'SHIFT_NOT_CLAIMABLE',
      'SHIFT_ALREADY_TAKEN',
      'CLAIM_NOT_PENDING',
      'PLAN_HAS_VIOLATIONS',
      'ASSIGNEE_NOT_IN_STORE',
    ])
      expect(apiErrorSchema.parse({ code, message: '' }).code).toBe(code);
  });
  test('new audit actions are listed', () => {
    const first = auditActions.indexOf('scheduling_settings.updated');
    expect(auditActions.slice(first, first + 13)).toEqual([
      'scheduling_settings.updated',
      'staffing_requirements.replaced',
      'staffing_exception.set',
      'staffing_exception.removed',
      'shift.created',
      'shift.updated',
      'shift.deleted',
      'shift_plan.published',
      'shift_claim.created',
      'shift_claim.approved',
      'shift_claim.rejected',
      'shift_claim.withdrawn',
      'shift.unassigned_on_leave',
    ]);
  });
});

describe('publishing and claims', () => {
  test('publish takes up to 6 distinct plans', () => {
    const p1 = { id, version: 1 };
    const p2 = { id: id2, version: 1 };
    expect(publishPlansRequestSchema.safeParse({ plans: [] }).success).toBe(false);
    expect(publishPlansRequestSchema.safeParse({ plans: [p1, p1] }).success).toBe(false);
    expect(publishPlansRequestSchema.safeParse({ plans: [p1, p2] }).success).toBe(true);
    expect(
      publishPlansRequestSchema.safeParse({
        plans: Array.from({ length: 7 }, (_, i) => ({
          id: `${id.slice(0, -1)}${String(i)}`,
          version: 1,
        })),
      }).success,
    ).toBe(false);
  });
  test('reject reason is optional text up to 200', () => {
    expect(rejectClaimRequestSchema.safeParse({ reason: null }).success).toBe(true);
    expect(rejectClaimRequestSchema.safeParse({ reason: '' }).success).toBe(false);
  });
  test('claim and open shift list parse', () => {
    const claim = {
      id,
      shiftId: id,
      storeId: id,
      claimant: { memberId: id, firstName: 'Mia', lastName: 'Schneider' },
      status: 'pending',
      reason: null,
      createdAt: '2026-12-14T08:00:00Z',
      decidedAt: null,
      decidedBy: null,
      shift: fullShift,
    };
    expect(shiftClaimSchema.safeParse(claim).success).toBe(true);
    expect(
      openShiftListSchema.safeParse({
        claimMode: 'instant',
        items: [{ shift: fullShift, claimable: true, blockers: [], myClaim: null }],
      }).success,
    ).toBe(true);
  });
  test('endpoints', () => {
    const s = '/v1/businesses/:businessId/stores/:storeId';
    expect(endpoints.shifts.range.path).toBe(`${s}/shifts`);
    expect(endpoints.shiftPlans.publish.path).toBe(`${s}/shift-plans/publish`);
    expect(endpoints.shiftClaims.withdraw.path).toBe(`${s}/shift-claims/:claimId/withdraw`);
    expect(endpoints.me.shifts.path).toBe('/v1/businesses/:businessId/me/shifts');
  });
});
