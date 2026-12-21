import { describe, expect, expectTypeOf, test } from 'vitest';
import {
  auditActions,
  auditEntrySchema,
  auditQuerySchema,
  type AuditAction,
  type AuditQuery,
} from '../src/index.js';

describe('audit contracts', () => {
  test('query filters by an inclusive range of calendar days', () => {
    expect(auditQuerySchema.parse({ from: '2026-03-01', to: '2026-03-31' })).toMatchObject({
      from: '2026-03-01',
      to: '2026-03-31',
    });
    expect(auditQuerySchema.safeParse({ from: '2026-03-01T00:00:00Z' }).success).toBe(false);
    expect(auditQuerySchema.safeParse({ to: '2026-02-30' }).success).toBe(false);
    expectTypeOf<AuditQuery['from']>().toEqualTypeOf<string | undefined>();
  });

  test('lists every audited action once', () => {
    expect(auditActions).toEqual([
      'business.created',
      'business.updated',
      'business.suspended',
      'business.unsuspended',
      'store.created',
      'store.updated',
      'store.archived',
      'member.joined',
      'member.updated',
      'member.left',
      'member.store_assigned',
      'member.store_unassigned',
      'owner.added',
      'owner.removed',
      'invitation.created',
      'invitation.revoked',
      'invitation.resent',
      'invitation.accepted',
      'permissions.changed',
      'contract.created',
      'pay_override.set',
      'pin.changed',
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
      'availability_request.created',
      'availability_request.updated',
      'availability_request.closed',
      'absence.requested',
      'absence.created',
      'absence.approved',
      'absence.rejected',
      'absence.withdrawn',
      'absence.cancelled',
      'absence.vacation_recounted',
      'vacation_adjustment.created',
      'vacation_settings.updated',
      'schedule_run.started',
      'schedule_run.applied',
      'schedule_run.cancelled',
      'schedule_run.failed',
      'schedule_run.expired',
      'shift.unassigned_on_absence',
      'kiosk_device.pairing_started',
      'kiosk_device.paired',
      'kiosk_device.revoked',
      'time_correction.created',
      'unplanned_time.approved',
      'unplanned_time.rejected',
      'time_tracking_settings.updated',
      'surcharge_rules.replaced',
      'payroll_settings.updated',
      'payroll_personnel_numbers.updated',
      'payroll_run.calculated',
      'payroll_run.finalized',
      'payroll_export.created',
      'payroll_export.downloaded',
    ]);
    expectTypeOf<'pin.changed'>().toExtend<AuditAction>();
  });

  test('entries keep unknown actions so older clients can show them raw', () => {
    const entry = {
      id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
      storeId: null,
      actor: { userId: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c', name: 'Mia Schneider' },
      action: 'shift.published',
      entityType: 'shift',
      entityId: 'x',
      before: null,
      after: null,
      reason: null,
      createdAt: '2026-03-01T10:00:00+01:00',
    };
    expect(auditEntrySchema.safeParse(entry).success).toBe(true);
    expect(auditEntrySchema.parse(entry).redacted).toBe(false);
    expect(auditEntrySchema.parse({ ...entry, redacted: true }).redacted).toBe(true);
    const missing: Partial<typeof entry> = { ...entry };
    delete missing.after;
    const issue = auditEntrySchema.safeParse(missing).error?.issues[0];
    expect(issue?.path).toEqual(['after']);
    expect(issue?.message).not.toBe('required');
    expect(issue?.message).toMatch(/null/);
  });
});
