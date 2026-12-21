import { grantRejections, sections } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { droppingUnknown } from './forward-compatible.js';
import { grantRejectionSchema, sectionSchema } from './permissions.js';
import { instantSchema, uuidSchema } from './primitives.js';
import { laborViolationListSchema } from './shifts.js';

/** Machine-readable error codes returned by the API and produced by clients. */
export const errorCodes = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'TOTP_REQUIRED',
  'TOTP_INVALID',
  'OWNER_2FA_REQUIRED',
  'EMAIL_NOT_VERIFIED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'EMAIL_TAKEN',
  'RATE_LIMITED',
  'TOKEN_INVALID',
  'TOKEN_EXPIRED',
  'BUSINESS_SUSPENDED',
  'INTERNAL',
  'NETWORK_ERROR',
  'INVALID_RESPONSE',
  'LAST_OWNER',
  'INVITATION_EMAIL_MISMATCH',
  'GRANT_NOT_ALLOWED',
  'PIN_TOO_SIMPLE',
  'CONTRACT_OVERLAP',
  'VACATION_BELOW_MINIMUM',
  'ALREADY_MEMBER',
  'INVITATION_PENDING',
  'STORE_ARCHIVED',
  'LABOR_RULE_VIOLATION',
  'VERSION_CONFLICT',
  'SHIFT_DAY_LOCKED',
  'SHIFT_NOT_CLAIMABLE',
  'SHIFT_ALREADY_TAKEN',
  'CLAIM_NOT_PENDING',
  'PLAN_HAS_VIOLATIONS',
  'ASSIGNEE_NOT_IN_STORE',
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
  'KIOSK_PAIRING_INVALID',
  'KIOSK_DEVICE_REVOKED',
  'KIOSK_CREDENTIALS_INVALID',
  'KIOSK_LOCKED',
  'KIOSK_NOT_STORE_MEMBER',
  'MONTH_LOCKED',
  'TIME_ENTRY_OVERLAP',
  'UNPLANNED_NOT_PENDING',
  'PAYROLL_MONTH_NOT_LOCKED',
  'PAYROLL_RUN_NOT_DRAFT',
  'PAYROLL_RUN_NOT_FINAL',
  'PAYROLL_INPUTS_CHANGED',
  'PAYROLL_RULES_MISSING',
  'PAYROLL_DATEV_NOT_CONFIGURED',
  'PAYROLL_PERSONNEL_NUMBER_MISSING',
  'PAYROLL_WAGE_TYPE_MISSING',
  'PERSONNEL_NUMBER_TAKEN',
] as const;
export type ErrorCode = (typeof errorCodes)[number];

const knownErrorCodes: readonly string[] = errorCodes;

/**
 * Error envelope returned by every failing API response. A code this client does not know yet is
 * read as `INTERNAL` (the HTTP status is kept by the client), so a newer server never turns a
 * translated error into an unreadable response on an older app build.
 */
export const apiErrorSchema = z.object({
  code: z.preprocess(
    (code) => (typeof code === 'string' && !knownErrorCodes.includes(code) ? 'INTERNAL' : code),
    z.enum(errorCodes),
  ),
  message: z.string(),
  details: z.unknown().optional(),
  requestId: z.string().optional(),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

/**
 * `details` of `GRANT_NOT_ALLOWED`: one entry per refused section. Entries naming a section or
 * reason this client does not know are dropped.
 */
export const grantNotAllowedDetailsSchema = droppingUnknown(
  z.array(z.object({ section: sectionSchema, reason: grantRejectionSchema })),
  { section: sections, reason: grantRejections },
);
export type GrantNotAllowedDetails = z.output<typeof grantNotAllowedDetailsSchema>;

/** `details` of `VACATION_BELOW_MINIMUM`: the statutory minimum in days per year. */
export const vacationBelowMinimumDetailsSchema = z.object({ minimum: z.number().nonnegative() });
export type VacationBelowMinimumDetails = z.output<typeof vacationBelowMinimumDetailsSchema>;

/** `details` of `LABOR_RULE_VIOLATION`: all violations of the rejected write. */
export const laborRuleViolationDetailsSchema = laborViolationListSchema;
export type LaborRuleViolationDetails = z.output<typeof laborRuleViolationDetailsSchema>;

/** `details` of `SHIFT_NOT_CLAIMABLE`: the violations that make the shift unclaimable for this person. */
export const shiftNotClaimableDetailsSchema = laborViolationListSchema;
export type ShiftNotClaimableDetails = z.output<typeof shiftNotClaimableDetailsSchema>;

/** `details` of `VERSION_CONFLICT`: the stored version, or `null` when the record is deleted. */
export const versionConflictDetailsSchema = z.object({
  currentVersion: z.number().int().nullable(),
});
export type VersionConflictDetails = z.output<typeof versionConflictDetailsSchema>;

/** `details` of `PLAN_HAS_VIOLATIONS`: the shifts that still break a hard rule. */
export const planHasViolationsDetailsSchema = z.object({ shiftIds: z.array(uuidSchema) });
export type PlanHasViolationsDetails = z.output<typeof planHasViolationsDetailsSchema>;

/** `details` of `PAYROLL_MONTH_NOT_LOCKED`: when the month can be locked and calculated. */
export const payrollMonthNotLockedDetailsSchema = z.object({ lockDueAt: instantSchema });
export type PayrollMonthNotLockedDetails = z.output<typeof payrollMonthNotLockedDetailsSchema>;

/** `details` of `PAYROLL_DATEV_NOT_CONFIGURED`: what is still missing. */
export const payrollDatevNotConfiguredDetailsSchema = z.object({
  missing: z.array(z.enum(['consultantNumber', 'clientNumber', 'confirmation'])),
});
export type PayrollDatevNotConfiguredDetails = z.output<
  typeof payrollDatevNotConfiguredDetailsSchema
>;

/** `details` of `PAYROLL_PERSONNEL_NUMBER_MISSING`: members without a personnel number. */
export const payrollPersonnelNumberMissingDetailsSchema = z.object({
  memberIds: z.array(uuidSchema),
});
export type PayrollPersonnelNumberMissingDetails = z.output<
  typeof payrollPersonnelNumberMissingDetailsSchema
>;

/** `details` of `PAYROLL_WAGE_TYPE_MISSING`: component keys without a wage type. */
export const payrollWageTypeMissingDetailsSchema = z.object({ componentKeys: z.array(z.string()) });
export type PayrollWageTypeMissingDetails = z.output<typeof payrollWageTypeMissingDetailsSchema>;
