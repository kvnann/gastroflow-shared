import {
  clockStates,
  timeEventTypes,
  timeFlags,
  timeTrackingDefaults,
} from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { droppingUnknown } from './forward-compatible.js';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';
import { dateRangeQuerySchema, shiftTimeSchema } from './scheduling.js';

export const timeEventTypeSchema = z.enum(timeEventTypes);
export const clockStateSchema = z.enum(clockStates);
export const timeFlagSchema = z.enum(timeFlags);
export type TimeFlagValue = z.output<typeof timeFlagSchema>;

/** Why the server did not record a kiosk event. */
export const kioskRejectCodes = [
  'CREDENTIALS_INVALID',
  'LOCKED',
  'NOT_STORE_MEMBER',
  'TICKET_INVALID',
  'OUT_OF_RANGE',
] as const;
export const kioskRejectCodeSchema = z.enum(kioskRejectCodes);
export type KioskRejectCode = z.output<typeof kioskRejectCodeSchema>;

const memberName = z.object({ firstName: z.string(), lastName: z.string() });
const reasonSchema = z.string().trim().min(3).max(500);

export const timeBreakSchema = z.object({
  startAt: instantSchema,
  endAt: instantSchema.nullable(),
});
export const unplannedStatusSchema = z.enum(['none', 'pending', 'approved', 'rejected', 'mixed']);

const timeEntryFields = {
  key: uuidSchema,
  memberId: uuidSchema,
  storeId: uuidSchema,
  workDate: isoDateSchema,
  startAt: instantSchema,
  endAt: instantSchema.nullable(),
  breaks: z.array(timeBreakSchema),
  state: clockStateSchema,
  workedMinutes: z.number().int().min(0),
  breakMinutes: z.number().int().min(0),
  plannedMinutes: z.number().int().min(0),
  plannedOverlapMinutes: z.number().int().min(0),
  unplannedMinutes: z.number().int().min(0),
  unplanned: z.object({
    status: unplannedStatusSchema,
    approvedMinutes: z.number().int().min(0),
    rejectedMinutes: z.number().int().min(0),
    pendingMinutes: z.number().int().min(0),
  }),
  shiftIds: z.array(uuidSchema),
  // An entry flagged by a newer server keeps its other flags on older clients.
  flags: droppingUnknown(z.array(timeFlagSchema), timeFlags),
  corrected: z.boolean(),
  locked: z.boolean(),
  version: z.number().int().min(1),
};

/** One work session of a member with its derived minutes and flags. */
export const timeEntrySchema = z.object({ ...timeEntryFields, member: memberName });
export type TimeEntry = z.output<typeof timeEntrySchema>;

export const noShowSchema = z.object({
  shiftId: uuidSchema,
  memberId: uuidSchema,
  member: memberName,
  date: isoDateSchema,
  startTime: shiftTimeSchema,
  endTime: shiftTimeSchema,
});
export type NoShow = z.output<typeof noShowSchema>;

/** A kiosk event the server refused; managers see it to correct the day by hand. */
export const rejectedKioskEventSchema = z.object({
  id: uuidSchema,
  deviceId: uuidSchema,
  deviceName: z.string(),
  clockCode: z.number().int().nullable(),
  member: z
    .object({ memberId: uuidSchema, firstName: z.string(), lastName: z.string() })
    .nullable(),
  type: timeEventTypeSchema,
  occurredAt: instantSchema,
  receivedAt: instantSchema,
  code: kioskRejectCodeSchema,
});
export type RejectedKioskEvent = z.output<typeof rejectedKioskEventSchema>;

export const timeEntryListQuerySchema = dateRangeQuerySchema(31).extend({
  memberId: uuidSchema.optional(),
  // z.coerce.boolean() would read "false" as true; the query string carries text.
  flagged: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
    .optional(),
});
export type TimeEntryListQuery = z.input<typeof timeEntryListQuerySchema>;

export const timeEntryListSchema = z.object({
  entries: z.array(timeEntrySchema),
  noShows: z.array(noShowSchema),
  rejected: z.array(rejectedKioskEventSchema),
  ignoredEventCount: z.number().int().min(0),
});
export type TimeEntryList = z.output<typeof timeEntryListSchema>;

export const liveStatuses = [
  'working',
  'paused',
  'out',
  'not_arrived',
  'done',
  'missing_clock_out',
] as const;

export const liveBoardSchema = z.object({
  date: isoDateSchema,
  members: z.array(
    z.object({
      memberId: uuidSchema,
      firstName: z.string(),
      lastName: z.string(),
      state: clockStateSchema,
      since: instantSchema.nullable(),
      status: z.enum(liveStatuses).catch('out'),
      shifts: z.array(
        z.object({ shiftId: uuidSchema, startTime: shiftTimeSchema, endTime: shiftTimeSchema }),
      ),
    }),
  ),
});
export type LiveBoard = z.output<typeof liveBoardSchema>;

export const unplannedDecisionRequestSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    version: z.number().int().min(1),
    reason: z.string().trim().min(1).max(500).nullable(),
  })
  .refine((v) => v.decision === 'approve' || v.reason !== null, {
    error: 'a rejection needs a reason',
    path: ['reason'],
  });
export type UnplannedDecisionRequest = z.input<typeof unplannedDecisionRequestSchema>;

const dayMs = 86_400_000;
const timesShape = {
  startAt: instantSchema,
  endAt: instantSchema,
  breaks: z.array(z.object({ startAt: instantSchema, endAt: instantSchema })).max(10),
};

interface Times {
  startAt: string;
  endAt: string;
  breaks: { startAt: string; endAt: string }[];
}

function validTimes(times: Times): boolean {
  const start = Date.parse(times.startAt);
  const end = Date.parse(times.endAt);
  if (!(end > start) || end - start > dayMs) return false;
  const breaks = times.breaks
    .map((b) => [Date.parse(b.startAt), Date.parse(b.endAt)] as const)
    .sort((a, b) => a[0] - b[0]);
  let cursor = start;
  for (const [from, to] of breaks) {
    if (!(to > from) || from < cursor || to > end) return false;
    cursor = to;
  }
  return true;
}
const timesIssue = {
  error: 'end must be after start (at most 24 h) and breaks must lie inside without overlapping',
  path: ['endAt'],
};

/** Start, end and breaks of a session as a manager sets them. */
export const correctionTimesSchema = z.object(timesShape).refine(validTimes, timesIssue);
export type CorrectionTimes = z.output<typeof correctionTimesSchema>;

/**
 * Manager correction. `adjust` replaces an entry's times (`entryKey`, `version` of the entry),
 * `add` records a session that has no events, `void` removes an entry from the count.
 */
export const createTimeCorrectionRequestSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('adjust'),
      entryKey: uuidSchema,
      version: z.number().int().min(1),
      ...timesShape,
      reason: reasonSchema,
    })
    .refine(validTimes, timesIssue),
  z
    .object({ kind: z.literal('add'), memberId: uuidSchema, ...timesShape, reason: reasonSchema })
    .refine(validTimes, timesIssue),
  z.object({
    kind: z.literal('void'),
    entryKey: uuidSchema,
    version: z.number().int().min(1),
    reason: reasonSchema,
  }),
]);
export type CreateTimeCorrectionRequest = z.input<typeof createTimeCorrectionRequestSchema>;

const storedTimesSchema = z.object(timesShape);

export const timeCorrectionSchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema,
  memberId: uuidSchema,
  member: memberName,
  workDate: isoDateSchema,
  entryKey: uuidSchema.nullable(),
  kind: z.enum(['adjust', 'add', 'void']),
  before: storedTimesSchema.nullable(),
  after: storedTimesSchema.nullable(),
  reason: z.string(),
  postLock: z.boolean(),
  createdAt: instantSchema,
  createdBy: z.object({ userId: uuidSchema, name: z.string() }),
});
export type TimeCorrection = z.output<typeof timeCorrectionSchema>;

export const timeCorrectionListQuerySchema = dateRangeQuerySchema(92).extend({
  memberId: uuidSchema.optional(),
});
export type TimeCorrectionListQuery = z.input<typeof timeCorrectionListQuerySchema>;

export const timeCorrectionResultSchema = z.object({
  correction: timeCorrectionSchema,
  entry: timeEntrySchema.nullable(),
});
export type TimeCorrectionResult = z.output<typeof timeCorrectionResultSchema>;

export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const monthStatusSchema = z.object({
  month: monthSchema,
  status: z.enum(['open', 'locked']),
  lockDueAt: instantSchema,
  lockedAt: instantSchema.nullable(),
  postLockCorrectionCount: z.number().int().min(0),
});
export type MonthStatus = z.output<typeof monthStatusSchema>;

export const monthStatusQuerySchema = z.object({
  year: z.coerce.number().int().min(2020).max(2099),
});

export const timeTrackingSettingsSchema = z.object({
  storeId: uuidSchema,
  missingClockOutGraceMinutes: z.number().int().min(30).max(720).multipleOf(15),
  punctualityToleranceMinutes: z.number().int().min(0).max(30),
  version: z.number().int().min(0),
});
export type TimeTrackingSettings = z.output<typeof timeTrackingSettingsSchema>;

/** Settings a store has until a manager saves its own. */
export const defaultTimeTrackingSettings = {
  missingClockOutGraceMinutes: timeTrackingDefaults.missingClockOutGraceMinutes,
  punctualityToleranceMinutes: timeTrackingDefaults.punctualityToleranceMinutes,
  version: 0,
} as const satisfies Omit<TimeTrackingSettings, 'storeId'>;

export const putTimeTrackingSettingsRequestSchema = timeTrackingSettingsSchema.omit({
  storeId: true,
});
export type PutTimeTrackingSettingsRequest = z.input<typeof putTimeTrackingSettingsRequestSchema>;

export const myTimeEntrySchema = z.object({ ...timeEntryFields, storeName: z.string() });
export type MyTimeEntry = z.output<typeof myTimeEntrySchema>;

export const myTimeEntriesQuerySchema = dateRangeQuerySchema(62);
