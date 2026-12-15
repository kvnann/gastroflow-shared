import { publicHolidayKeys } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { droppingUnknown } from './forward-compatible.js';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';
import { dateRangeQuerySchema } from './scheduling.js';
import { regionSchema } from './stores.js';

/** Vacation amount in days; whole or half days only. */
export const vacationDaysSchema = z.number().min(-366).max(366).multipleOf(0.5);

export const absenceTypeSchema = z.enum(['vacation', 'sick', 'unpaid', 'other']);
export type AbsenceType = z.output<typeof absenceTypeSchema>;
export const absenceStatusSchema = z.enum([
  'requested',
  'approved',
  'rejected',
  'withdrawn',
  'cancelled',
]);
export type AbsenceStatus = z.output<typeof absenceStatusSchema>;
export const absenceSourceSchema = z.enum(['availability_form', 'worker_request', 'manager']);
export type AbsenceSource = z.output<typeof absenceSourceSchema>;

const personRef = z.object({ memberId: uuidSchema, name: z.string() });
const reasonSchema = z.string().min(1).max(200);
const dateRangeFields = { from: isoDateSchema, to: isoDateSchema };
const fromBeforeTo = {
  check: ({ from, to }: { from: string; to: string }) => from <= to,
  error: 'from must not be after to',
  path: ['to'],
};

/** `type` is `null` for callers without `absences: edit` looking at somebody else's absence (health data). */
export const absenceSchema = z.object({
  id: uuidSchema,
  memberId: uuidSchema,
  member: z.object({ firstName: z.string(), lastName: z.string() }),
  storeId: uuidSchema,
  type: absenceTypeSchema.nullable(),
  status: absenceStatusSchema,
  source: absenceSourceSchema,
  ...dateRangeFields,
  paid: z.boolean(),
  vacationDays: vacationDaysSchema.nullable(),
  note: z.string().nullable(),
  decisionReason: z.string().nullable(),
  decidedAt: instantSchema.nullable(),
  decidedBy: personRef.nullable(),
  createdAt: instantSchema,
  version: z.number().int().min(1),
});
export type Absence = z.output<typeof absenceSchema>;

/** Absence list; entries with a type, status or source this client does not know yet are dropped. */
export const absenceListSchema = droppingUnknown(z.array(absenceSchema), {
  type: absenceTypeSchema.options,
  status: absenceStatusSchema.options,
  source: absenceSourceSchema.options,
});

export const absenceListQuerySchema = dateRangeQuerySchema(92).safeExtend({
  status: absenceStatusSchema.optional(),
});

const yearSchema = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().min(2020).max(2099));

/** Query of the per-year endpoints; the year arrives as a query string. */
export const yearQuerySchema = z.object({ year: yearSchema });

/** Manager entry; the absence is approved immediately. */
export const createAbsenceRequestSchema = z
  .object({
    memberId: uuidSchema,
    type: absenceTypeSchema,
    ...dateRangeFields,
    paid: z.boolean().optional(),
    note: z.string().max(500).nullable(),
    allowNegative: z.boolean().optional(),
  })
  .refine(fromBeforeTo.check, { error: fromBeforeTo.error, path: fromBeforeTo.path });
export type CreateAbsenceRequest = z.input<typeof createAbsenceRequestSchema>;

/** Worker request; only vacation and sick notes can be requested. */
export const requestAbsenceSchema = z
  .object({
    storeId: uuidSchema,
    type: z.enum(['vacation', 'sick']),
    ...dateRangeFields,
    note: z.string().max(500).nullable(),
  })
  .refine(fromBeforeTo.check, { error: fromBeforeTo.error, path: fromBeforeTo.path });
export type RequestAbsence = z.input<typeof requestAbsenceSchema>;

export const approveAbsenceRequestSchema = z.object({
  version: z.number().int().min(1),
  vacationDays: vacationDaysSchema.optional(),
  allowNegative: z.boolean().optional(),
});
export type ApproveAbsenceRequest = z.input<typeof approveAbsenceRequestSchema>;

export const rejectAbsenceRequestSchema = z.object({
  version: z.number().int().min(1),
  reason: reasonSchema.nullable(),
});
export type RejectAbsenceRequest = z.input<typeof rejectAbsenceRequestSchema>;

export const cancelAbsenceRequestSchema = z.object({
  version: z.number().int().min(1),
  reason: reasonSchema,
});
export type CancelAbsenceRequest = z.input<typeof cancelAbsenceRequestSchema>;

export const withdrawAbsenceRequestSchema = z.object({ version: z.number().int().min(1) });

export const absenceWarningSchema = z.enum([
  'BALANCE_NEGATIVE',
  'SHIFTS_RELEASED',
  'VACATION_RECOUNTED',
]);
export type AbsenceWarning = z.output<typeof absenceWarningSchema>;

export const absenceWriteResultSchema = z.object({
  absence: absenceSchema,
  warnings: droppingUnknown(z.array(absenceWarningSchema), absenceWarningSchema.options),
});
export type AbsenceWriteResult = z.output<typeof absenceWriteResultSchema>;

/** All amounts in days. */
export const vacationBalanceSchema = z.object({
  memberId: uuidSchema,
  year: z.number().int(),
  allowance: z.number(),
  carriedOver: z.number(),
  carryOverUsed: z.number(),
  carryOverExpired: z.number(),
  carryOverExpiresOn: isoDateSchema.nullable(),
  adjustments: z.number(),
  taken: z.number(),
  planned: z.number(),
  requested: z.number(),
  remaining: z.number(),
});
export type VacationBalance = z.output<typeof vacationBalanceSchema>;

export const vacationAdjustmentSchema = z.object({
  id: uuidSchema,
  memberId: uuidSchema,
  year: z.number().int(),
  days: vacationDaysSchema.refine((days) => days !== 0, { error: 'must not be zero' }),
  reason: reasonSchema,
  createdAt: instantSchema,
  createdBy: personRef,
});
export type VacationAdjustment = z.output<typeof vacationAdjustmentSchema>;

export const createVacationAdjustmentRequestSchema = vacationAdjustmentSchema
  .pick({ days: true, reason: true })
  .extend({ year: z.number().int().min(2020).max(2099) });
export type CreateVacationAdjustmentRequest = z.input<typeof createVacationAdjustmentRequestSchema>;

const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** 29 February is refused on purpose: the deadline must exist in every year. */
export const carryOverUntilSchema = z
  .string()
  .regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  .refine((value) => {
    const [month, day] = value.split('-').map(Number) as [number, number];
    const last = month === 2 ? 28 : (daysInMonth[month - 1] ?? 0);
    return day <= last;
  }, 'Invalid month and day');

/** `carryOverUntil: null` means carried days never expire. */
export const vacationSettingsSchema = z.object({
  carryOverUntil: carryOverUntilSchema.nullable(),
  version: z.number().int().min(0),
});
export type VacationSettings = z.output<typeof vacationSettingsSchema>;

export const publicHolidaySchema = z.object({
  date: isoDateSchema,
  key: z.enum(publicHolidayKeys),
  region: regionSchema,
});
export type PublicHoliday = z.output<typeof publicHolidaySchema>;

export const publicHolidayListSchema = droppingUnknown(z.array(publicHolidaySchema), {
  key: publicHolidayKeys,
});

export const publicHolidayQuerySchema = z.object({ region: regionSchema, year: yearSchema });
export type PublicHolidayQuery = z.input<typeof publicHolidayQuerySchema>;
