import { daysBetween, isoWeekday } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { employmentTypeSchema } from './employment.js';
import { isoDateSchema, uuidSchema } from './primitives.js';
import { scheduleProgressPhaseSchema, scheduleRunErrorCodeSchema } from './schedule-runs.js';
import { shiftTimeSchema } from './scheduling.js';
import { timezoneFormatSchema } from './stores.js';

/** Version of the job payloads; additive optional fields keep it, anything else bumps it. */
export const scheduleContractVersion = 1;

/** BullMQ queues between the backend and the solver. */
export const scheduleQueues = { generate: 'schedule.generate', result: 'schedule.result' } as const;

/** BullMQ job names; the job id of both is the run id. */
export const scheduleJobNames = { generate: 'generate', result: 'result' } as const;

const minutes = z.number().int().min(0);

const breakStepSchema = z.object({ afterMinutes: minutes, minBreak: minutes });

/** Zod mirror of the domain `LaborRuleSet`, so the solver receives the rules the backend applies. */
export const laborRuleSetSchema = z.object({
  id: z.string().min(1).max(40),
  country: z.string().length(2),
  validFrom: isoDateSchema,
  adultFromAge: z.number().int().min(1).max(30),
  adult: z.object({
    maxDailyMinutes: minutes,
    breaks: z.array(breakStepSchema).max(10),
    restMinutes: z.object({ min: minutes, max: minutes, default: minutes }),
    softWeeklyMinutes: minutes,
    freeSundaysPerYear: z.number().int().min(0).max(53),
  }),
  minor: z.object({
    maxDailyMinutes: minutes,
    maxWeeklyMinutes: minutes,
    maxDaysPerWeek: z.number().int().min(1).max(7),
    restMinutes: minutes,
    breaks: z.array(breakStepSchema).max(10),
    window: z.object({
      startMinutes: z.number().int().min(0).max(1440),
      endMinutes: z.number().int().min(0).max(1440),
      relaxedFromAge: z.number().int().min(1).max(30),
      relaxedEndMinutes: z.number().int().min(0).max(1440),
    }),
  }),
});

const maxPeriodDays = 42;

const periodSchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine((p) => isoWeekday(p.from) === 1, { error: 'from must be a Monday', path: ['from'] })
  .refine((p) => isoWeekday(p.to) === 7, { error: 'to must be a Sunday', path: ['to'] })
  .refine(
    (p) => {
      const days = daysBetween(p.from, p.to) + 1;
      return days >= 7 && days <= maxPeriodDays;
    },
    { error: `the period spans 1 to ${String(maxPeriodDays / 7)} weeks`, path: ['to'] },
  );

const timeRangeSchema = z.object({ startTime: shiftTimeSchema, endTime: shiftTimeSchema });

const openShiftSchema = z.object({
  date: isoDateSchema,
  startTime: shiftTimeSchema,
  endTime: shiftTimeSchema,
  plannedBreakMinutes: minutes.max(240),
});

const fixedShiftSchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema,
  date: isoDateSchema,
  startTime: shiftTimeSchema,
  endTime: shiftTimeSchema,
  plannedBreakMinutes: minutes.max(240),
  timeZone: timezoneFormatSchema,
  restMinutes: minutes.max(1440),
});

const workerSchema = z.object({
  memberId: uuidSchema,
  /** First date the worker counts as an adult (18th birthday); `null` = adult or unknown. */
  adultFrom: isoDateSchema.nullable(),
  /** First date a minor may work the relaxed hours (16th birthday); `null` = not applicable. */
  relaxedFrom: isoDateSchema.nullable(),
  employmentType: employmentTypeSchema,
  weeks: z
    .array(
      z.object({
        weekStart: isoDateSchema,
        targetMinutes: minutes,
        maxMinutes: minutes.nullable(),
      }),
    )
    .max(6),
  months: z
    .array(
      z.object({
        month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
        maxMinutes: minutes.nullable(),
      }),
    )
    .max(3),
  availability: z
    .array(z.object({ date: isoDateSchema, ranges: z.array(timeRangeSchema).min(1).max(3) }))
    .max(maxPeriodDays),
  fixedShifts: z.array(fixedShiftSchema).max(300),
  previousShifts: z
    .array(z.object({ date: isoDateSchema, startTime: shiftTimeSchema, endTime: shiftTimeSchema }))
    .max(50),
});

/**
 * Job payload of `schedule.generate`: everything the solver needs for one store and period.
 *
 * Semantics the solver relies on:
 * - A date missing from a worker's `availability` means unavailable. `00:00`-`00:00` is the whole
 *   day; an `endTime` at or before `startTime` ends on the next day.
 * - Fixed shifts with `storeId === request.storeId` count toward coverage; all fixed shifts count
 *   for the labor rules.
 * - `weeks[].targetMinutes`, `weeks[].maxMinutes` and `months[].maxMinutes` are what **generated**
 *   shifts may still use: the backend has already subtracted every existing shift, fixed ones
 *   included. The law's limits in `rules` are absolute and the solver counts fixed shifts against them.
 * - `maxMinutes: null` means no contract cap; the law and the Minijob cap still apply.
 * - `months` lists every calendar month the period touches.
 * - `demand` has one entry per date of the period, ascending; `windows: []` means no demand.
 *
 * Unknown keys are stripped when parsing; the solver ignores unknown fields.
 */
export const scheduleRequestSchema = z.object({
  schemaVersion: z.literal(scheduleContractVersion),
  runId: uuidSchema,
  businessId: uuidSchema,
  storeId: uuidSchema,
  timezone: timezoneFormatSchema,
  period: periodSchema,
  slotMinutes: z.literal(15),
  rules: laborRuleSetSchema,
  store: z.object({
    minShiftMinutes: minutes,
    maxShiftMinutes: minutes,
    restMinutes: minutes.max(1440),
  }),
  demand: z
    .array(
      z.object({
        date: isoDateSchema,
        windows: z
          .array(
            z.object({
              startTime: shiftTimeSchema,
              endTime: shiftTimeSchema,
              headcount: z.number().int().min(1).max(50),
            }),
          )
          .max(24),
      }),
    )
    .max(maxPeriodDays),
  existingOpenShifts: z.array(openShiftSchema).max(2000),
  workers: z.array(workerSchema).max(200),
  options: z.object({
    timeLimitSeconds: z.number().int().min(5).max(60),
    // OR-Tools takes a 32-bit seed.
    randomSeed: minutes.max(2147483647),
  }),
});
export type ScheduleRequest = z.output<typeof scheduleRequestSchema>;

/** Job payload of `schedule.result`, sent by the solver once per run. */
export const scheduleResultSchema = z
  .object({
    schemaVersion: z.literal(scheduleContractVersion),
    runId: uuidSchema,
    businessId: uuidSchema,
    storeId: uuidSchema,
    status: z.enum(['optimal', 'feasible', 'no_solution', 'error']),
    error: z
      .object({
        code: scheduleRunErrorCodeSchema.extract([
          'INVALID_REQUEST',
          'UNSUPPORTED_VERSION',
          'SOLVER_ERROR',
        ]),
        message: z.string().max(500),
      })
      .nullable(),
    solveSeconds: z.number().min(0),
    shifts: z
      .array(
        z.object({
          date: isoDateSchema,
          startTime: shiftTimeSchema,
          endTime: shiftTimeSchema,
          plannedBreakMinutes: minutes,
          assigneeMemberId: uuidSchema.nullable(),
        }),
      )
      .max(5000),
    summary: z
      .object({
        demandMinutes: minutes,
        coveredMinutes: minutes,
        coveragePermille: z.number().int().min(0).max(1000),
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
          z.object({ memberId: uuidSchema, plannedMinutes: minutes, targetMinutes: minutes }),
        ),
      })
      .nullable(),
    legality: z.object({ checkedShiftCount: minutes, droppedAssignments: minutes }),
  })
  .refine((result) => (result.status === 'error') === (result.error !== null), {
    error: 'error must be set exactly when status is "error"',
    path: ['error'],
  });
export type ScheduleResult = z.output<typeof scheduleResultSchema>;

/** Progress message the solver publishes while a run is being solved. */
export const scheduleProgressSchema = z.object({
  runId: uuidSchema,
  businessId: uuidSchema,
  storeId: uuidSchema,
  phase: scheduleProgressPhaseSchema,
  percent: z.number().int().min(0).max(100),
});
export type ScheduleProgress = z.output<typeof scheduleProgressSchema>;

/** Return value of a completed `schedule.generate` job; the result itself travels on `schedule.result`. */
export const scheduleJobReturnSchema = z.object({
  runId: uuidSchema,
  status: scheduleResultSchema.shape.status,
});
export type ScheduleJobReturn = z.output<typeof scheduleJobReturnSchema>;
