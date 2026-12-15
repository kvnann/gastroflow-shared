import { laborRuleCodes, minutesOfDay } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { droppingUnknown } from './forward-compatible.js';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';
import { scheduleRunSchema } from './schedule-runs.js';
import { dateRangeQuerySchema, shiftTimeSchema } from './scheduling.js';

export const laborViolationSchema = z.object({
  code: z.enum(laborRuleCodes),
  severity: z.enum(['hard', 'soft']),
  limit: z.number().nullable(),
  actual: z.number().nullable(),
  conflictingShiftId: uuidSchema.nullable(),
});
export type LaborViolationDto = z.output<typeof laborViolationSchema>;

/** Violation list that drops entries with a rule code this client does not know yet. */
export const laborViolationListSchema = droppingUnknown(z.array(laborViolationSchema), {
  code: laborRuleCodes,
});

export const shiftPlanStatusSchema = z.enum(['draft', 'published']);

/** The shifts of one store and ISO week (`weekStart` is the Monday). */
export const shiftPlanSchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema,
  weekStart: isoDateSchema,
  status: shiftPlanStatusSchema,
  version: z.number().int(),
  publishedAt: instantSchema.nullable(),
});
export type ShiftPlan = z.output<typeof shiftPlanSchema>;

/** `violations` is empty for callers without `shifts: edit`. */
export const shiftSchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema,
  planId: uuidSchema,
  date: isoDateSchema,
  startTime: shiftTimeSchema,
  endTime: shiftTimeSchema,
  plannedBreakMinutes: z.number().int().min(0).max(180),
  description: z.string().min(1).max(200).nullable(),
  assigneeMemberId: uuidSchema.nullable(),
  startsAt: instantSchema,
  endsAt: instantSchema,
  version: z.number().int().min(1),
  published: z.boolean(),
  pendingClaimCount: z.number().int().min(0),
  violations: laborViolationListSchema,
});
export type Shift = z.output<typeof shiftSchema>;

const shiftFieldsObject = z.object({
  date: isoDateSchema,
  startTime: shiftTimeSchema,
  endTime: shiftTimeSchema,
  plannedBreakMinutes: z.number().int().min(0).max(180),
  description: z.string().min(1).max(200).nullable(),
  assigneeMemberId: uuidSchema.nullable(),
});

function spanMinutes(startTime: string, endTime: string): number {
  const start = minutesOfDay(startTime);
  const end = minutesOfDay(endTime);
  return end <= start ? end + 1440 - start : end - start;
}

interface TimeFields {
  startTime?: string | undefined;
  endTime?: string | undefined;
  plannedBreakMinutes?: number | undefined;
}

// Checks only what the given fields allow, so a partial update is validated as far as it can be.
function validTimes({ startTime, endTime, plannedBreakMinutes }: TimeFields): boolean {
  if (startTime === undefined || endTime === undefined) return true;
  if (startTime === endTime) return false;
  return plannedBreakMinutes === undefined || plannedBreakMinutes < spanMinutes(startTime, endTime);
}
const timesIssue = {
  error: 'endTime must differ from startTime and the break must be shorter than the shift',
  path: ['endTime'],
};

export const shiftFieldsSchema = shiftFieldsObject.refine(validTimes, timesIssue);
export const createShiftRequestSchema = shiftFieldsSchema;
export type CreateShiftRequest = z.input<typeof createShiftRequestSchema>;

export const updateShiftRequestSchema = shiftFieldsObject
  .partial()
  .extend({ version: z.number().int().min(1) })
  .refine(validTimes, timesIssue)
  .refine(
    (update) => Object.entries(update).some(([key, v]) => key !== 'version' && v !== undefined),
    { error: 'at least one field besides version is required' },
  );
export type UpdateShiftRequest = z.input<typeof updateShiftRequestSchema>;

/** Create and update response; `warnings` holds soft violations only. */
export const shiftWriteResultSchema = z.object({
  shift: shiftSchema,
  warnings: laborViolationListSchema,
});
export type ShiftWriteResult = z.output<typeof shiftWriteResultSchema>;

/** `birthDate` is sent only to holders of `shifts: edit`. */
export const rosterEntrySchema = z.object({
  memberId: uuidSchema,
  firstName: z.string(),
  lastName: z.string(),
  role: z.enum(['owner', 'manager', 'worker']).catch('worker'),
  active: z.boolean(),
  birthDate: isoDateSchema.nullable(),
});
export type RosterEntry = z.output<typeof rosterEntrySchema>;

/** A rostered person's shift in another store; sent only to holders of `shifts: edit`. */
export const externalShiftSchema = z.object({
  id: uuidSchema,
  memberId: uuidSchema,
  storeId: uuidSchema,
  date: isoDateSchema,
  startTime: shiftTimeSchema,
  endTime: shiftTimeSchema,
  plannedBreakMinutes: z.number().int().min(0).max(180),
  timezone: z.string(),
  restMinutes: z.number().int(),
  startsAt: instantSchema,
  endsAt: instantSchema,
});
export type ExternalShift = z.output<typeof externalShiftSchema>;

export const planViewQuerySchema = dateRangeQuerySchema(42);

export const planViewSchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  timezone: z.string(),
  today: isoDateSchema,
  restMinutes: z.number().int(),
  canEdit: z.boolean(),
  plans: z.array(shiftPlanSchema),
  shifts: z.array(shiftSchema),
  roster: z.array(rosterEntrySchema),
  externalShifts: z.array(externalShiftSchema),
  activeRun: scheduleRunSchema
    .pick({ id: true, status: true, progress: true, from: true, to: true })
    .nullable(),
});
export type PlanView = z.output<typeof planViewSchema>;

export const publishPreviewSchema = z.object({
  plan: shiftPlanSchema,
  shiftCount: z.number().int().min(0),
  openShiftCount: z.number().int().min(0),
  workMinutes: z.number().int().min(0),
  hardViolationCount: z.number().int().min(0),
  softViolationCount: z.number().int().min(0),
  members: z.array(
    z.object({
      memberId: uuidSchema,
      firstName: z.string(),
      lastName: z.string(),
      shiftCount: z.number().int().min(0),
      workMinutes: z.number().int().min(0),
    }),
  ),
});
export type PublishPreview = z.output<typeof publishPreviewSchema>;

export const publishPlansRequestSchema = z.object({
  plans: z
    .array(z.object({ id: uuidSchema, version: z.number().int() }))
    .min(1)
    .max(6)
    .refine((plans) => new Set(plans.map((plan) => plan.id)).size === plans.length, {
      error: 'plan ids must be unique',
    }),
});
export type PublishPlansRequest = z.input<typeof publishPlansRequestSchema>;

export const publishPlansResponseSchema = z.object({ plans: z.array(shiftPlanSchema) });

export const myShiftSchema = shiftSchema.extend({ storeName: z.string() });
export type MyShift = z.output<typeof myShiftSchema>;

export const myShiftsQuerySchema = dateRangeQuerySchema(92);

/** Query of `DELETE shifts/:shiftId`; the version arrives as a query string. */
export const deleteShiftQuerySchema = z.object({
  version: z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(1)),
});
