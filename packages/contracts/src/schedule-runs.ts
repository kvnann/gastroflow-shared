import { z } from 'zod';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';
import { shiftTimeSchema } from './scheduling.js';

/** `running` is derived by the server from the job's progress. */
export const scheduleRunStatusSchema = z.enum([
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
  'expired',
]);
export type ScheduleRunStatus = z.output<typeof scheduleRunStatusSchema>;

export const scheduleRunErrorCodeSchema = z.enum([
  'INVALID_REQUEST',
  'UNSUPPORTED_VERSION',
  'SOLVER_ERROR',
  'EXPIRED',
  'ENQUEUE_FAILED',
  'APPLY_FAILED',
]);
export type ScheduleRunErrorCode = z.output<typeof scheduleRunErrorCodeSchema>;

export const scheduleProgressPhaseSchema = z.enum(['preparing', 'solving', 'checking']);
export type ScheduleProgressPhase = z.output<typeof scheduleProgressPhaseSchema>;

export const createScheduleRunRequestSchema = z.object({
  availabilityRequestId: uuidSchema,
  replaceDraftShifts: z.boolean(),
  overtimeMinutesPerWeek: z.number().int().min(0).max(600).multipleOf(15),
});
export type CreateScheduleRunRequest = z.input<typeof createScheduleRunRequestSchema>;

const minutes = z.number().int().min(0);

export const scheduleRunSummarySchema = z.object({
  solverStatus: z.enum(['optimal', 'feasible', 'no_solution']),
  solveSeconds: z.number().min(0),
  demandMinutes: minutes,
  coveredMinutes: minutes,
  coveragePermille: z.number().int().min(0).max(1000),
  shiftCount: minutes,
  openShiftCount: minutes,
  droppedAssignments: minutes,
  nonResponderCount: minutes,
  pendingAbsenceCount: minutes,
  unfilled: z
    .array(
      z.object({
        date: isoDateSchema,
        startTime: shiftTimeSchema,
        endTime: shiftTimeSchema,
        missing: z.number().int().min(1),
      }),
    )
    .max(1000),
  workers: z.array(
    z.object({
      memberId: uuidSchema,
      firstName: z.string(),
      lastName: z.string(),
      plannedMinutes: minutes,
      targetMinutes: minutes,
      maxMinutes: minutes.nullable(),
    }),
  ),
});
export type ScheduleRunSummary = z.output<typeof scheduleRunSummarySchema>;

/** An error code this client does not know yet reads as `null`. */
export const scheduleRunSchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema,
  availabilityRequestId: uuidSchema,
  from: isoDateSchema,
  to: isoDateSchema,
  status: scheduleRunStatusSchema,
  progress: z
    .object({ phase: scheduleProgressPhaseSchema, percent: z.number().int().min(0).max(100) })
    .nullable(),
  options: createScheduleRunRequestSchema,
  summary: scheduleRunSummarySchema.nullable(),
  errorCode: scheduleRunErrorCodeSchema.nullable().catch(null),
  requestedBy: z.object({ memberId: uuidSchema, name: z.string() }),
  createdAt: instantSchema,
  finishedAt: instantSchema.nullable(),
});
export type ScheduleRun = z.output<typeof scheduleRunSchema>;

export const scheduleRunListQuerySchema = z.object({
  limit: z
    .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().min(1).max(20))
    .optional(),
});
