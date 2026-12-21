import { z } from 'zod';
import { pageLimitSchema } from './pagination.js';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';

/** Actions the API records in the audit log; backend and translations share this list. */
export const auditActions = [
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
] as const;
export type AuditAction = (typeof auditActions)[number];

// z.unknown() accepts a missing key; the API always sends before/after, using null for none.
const snapshotSchema = z
  .unknown()
  .refine((v) => v !== undefined, { error: 'must be present; use null for no value' });

/**
 * One audit log entry. `action` stays a plain string so entries recorded by a newer server
 * (new actions in later phases) still parse; clients fall back to the raw action text.
 */
export const auditEntrySchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema.nullable(),
  actor: z.object({ userId: uuidSchema, name: z.string() }),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  before: snapshotSchema,
  after: snapshotSchema,
  reason: z.string().nullable(),
  createdAt: instantSchema,
  redacted: z.boolean().default(false),
});
export type AuditEntry = z.output<typeof auditEntrySchema>;

/**
 * Filters and paging for the audit log. `from` and `to` are calendar days in the store's time
 * zone, both inclusive.
 */
export const auditQuerySchema = z.object({
  storeId: uuidSchema.optional(),
  action: z.string().max(80).optional(),
  entityType: z.string().max(80).optional(),
  entityId: z.string().max(80).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  cursor: z.string().optional(),
  limit: pageLimitSchema,
});
export type AuditQuery = z.input<typeof auditQuerySchema>;
