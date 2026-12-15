import { daysBetween, isoWeekday } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';
import { shiftTimeSchema } from './scheduling.js';
import { timeSpansOverlap } from './time-spans.js';

const periodFields = { from: isoDateSchema, to: isoDateSchema };

function isWholeWeeks({ from, to }: { from: string; to: string }): boolean {
  if (isoWeekday(from) !== 1 || isoWeekday(to) !== 7 || to < from) return false;
  const weeks = (daysBetween(from, to) + 1) / 7;
  return weeks >= 1 && weeks <= 6;
}
const periodIssue = {
  error: 'period must run from a Monday to a Sunday and cover 1 to 6 weeks',
  path: ['to'],
};

/** Whole ISO weeks, Monday to Sunday, 1 to 6 weeks. */
export const availabilityPeriodSchema = z.object(periodFields).refine(isWholeWeeks, periodIssue);
export type AvailabilityPeriod = z.output<typeof availabilityPeriodSchema>;

const memberRef = z.object({ memberId: uuidSchema, name: z.string() });
const noteSchema = z.string().min(1).max(500);

export const availabilityRequestStatusSchema = z.enum(['open', 'closed']);
export type AvailabilityRequestStatus = z.output<typeof availabilityRequestStatusSchema>;

/** `status` is `closed` once `closedAt` is set or the deadline has passed. */
export const availabilityRequestSchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema,
  ...periodFields,
  deadline: instantSchema,
  note: noteSchema.nullable(),
  status: availabilityRequestStatusSchema,
  closedAt: instantSchema.nullable(),
  createdAt: instantSchema,
  createdBy: memberRef,
  memberCount: z.number().int().min(0),
  responseCount: z.number().int().min(0),
  version: z.number().int().min(1),
});
export type AvailabilityRequest = z.output<typeof availabilityRequestSchema>;

/** The deadline may lie after the period starts: late forms are allowed. */
export const createAvailabilityRequestSchema = z
  .object({ ...periodFields, deadline: instantSchema, note: noteSchema.nullable() })
  .refine(isWholeWeeks, periodIssue);
export type CreateAvailabilityRequest = z.input<typeof createAvailabilityRequestSchema>;

export const updateAvailabilityRequestSchema = z
  .object({
    deadline: instantSchema.optional(),
    note: noteSchema.nullable().optional(),
    version: z.number().int().min(1),
  })
  .refine((update) => update.deadline !== undefined || update.note !== undefined, {
    error: 'at least one field besides version is required',
  });
export type UpdateAvailabilityRequest = z.input<typeof updateAvailabilityRequestSchema>;

export const closeAvailabilityRequestSchema = z.object({ version: z.number().int().min(1) });

export const availabilityRequestListQuerySchema = z.object({
  status: availabilityRequestStatusSchema.optional(),
});

/** `endTime` at or before `startTime` runs into the next day; equal times are refused. */
export const availabilityRangeSchema = z
  .object({ startTime: shiftTimeSchema, endTime: shiftTimeSchema })
  .refine((range) => range.startTime !== range.endTime, {
    error: 'endTime must differ from startTime',
    path: ['endTime'],
  });
export type AvailabilityRange = z.output<typeof availabilityRangeSchema>;

/** `available` with no ranges means the whole day. */
export const availabilityDaySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('available'),
    date: isoDateSchema,
    ranges: z
      .array(availabilityRangeSchema)
      .max(3)
      .refine((ranges) => !timeSpansOverlap(ranges), { error: 'ranges must not overlap' }),
  }),
  z.object({ kind: z.literal('unavailable'), date: isoDateSchema }),
  z.object({ kind: z.literal('vacation'), date: isoDateSchema }),
]);
export type AvailabilityDay = z.output<typeof availabilityDaySchema>;

/** The server checks that the dates are exactly the period of the request. */
export const submitAvailabilityRequestSchema = z.object({
  days: z
    .array(availabilityDaySchema)
    .max(42)
    .refine((days) => new Set(days.map((day) => day.date)).size === days.length, {
      error: 'each date may appear once',
    }),
  note: noteSchema.nullable(),
  version: z.number().int().min(1).optional(),
});
export type SubmitAvailabilityRequest = z.input<typeof submitAvailabilityRequestSchema>;

export const availabilityResponseSchema = z.object({
  id: uuidSchema,
  requestId: uuidSchema,
  memberId: uuidSchema,
  days: z.array(availabilityDaySchema),
  note: noteSchema.nullable(),
  submittedAt: instantSchema,
  updatedAt: instantSchema,
  version: z.number().int().min(1),
});
export type AvailabilityResponse = z.output<typeof availabilityResponseSchema>;

export const myAvailabilityRequestSchema = availabilityRequestSchema.extend({
  storeName: z.string(),
  myResponse: availabilityResponseSchema.nullable(),
});
export type MyAvailabilityRequest = z.output<typeof myAvailabilityRequestSchema>;

export const availabilityOverviewSchema = z.object({
  request: availabilityRequestSchema,
  members: z.array(
    z.object({
      memberId: uuidSchema,
      firstName: z.string(),
      lastName: z.string(),
      role: z.enum(['owner', 'manager', 'worker']).catch('worker'),
      responded: z.boolean(),
      response: availabilityResponseSchema.nullable(),
    }),
  ),
});
export type AvailabilityOverview = z.output<typeof availabilityOverviewSchema>;
