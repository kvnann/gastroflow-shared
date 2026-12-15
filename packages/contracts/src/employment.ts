import { z } from 'zod';
import { droppingUnknown } from './forward-compatible.js';
import { isoDateSchema, moneyCentsSchema, uuidSchema } from './primitives.js';
import { weekdaySchema } from './scheduling.js';

export const employmentTypeSchema = z.enum([
  'full_time',
  'part_time',
  'minijob',
  'werkstudent',
  'apprentice',
  'other',
]);
export type EmploymentType = z.output<typeof employmentTypeSchema>;
export const payTypeSchema = z.enum(['hourly', 'fixed', 'fixed_plus_hourly']);
export type PayType = z.output<typeof payTypeSchema>;

export const contractWarningSchema = z.enum(['BELOW_MINIMUM_WAGE', 'MINIJOB_CAP_EXCEEDED']);
export type ContractWarning = z.output<typeof contractWarningSchema>;

const contractFieldsSchema = z.object({
  type: employmentTypeSchema,
  validFrom: isoDateSchema,
  weeklyMinutes: z.number().int().min(0).max(3600),
  workingDaysPerWeek: z.number().int().min(1).max(6),
  /** ISO weekdays the worker is contracted for; `null` means the first `workingDaysPerWeek` weekdays. */
  workingWeekdays: z.array(weekdaySchema).min(1).max(6).nullable().default(null),
  payType: payTypeSchema,
  hourlyRateCents: moneyCentsSchema.nullable(),
  monthlySalaryCents: moneyCentsSchema.nullable(),
  extraHourlyRateCents: moneyCentsSchema.nullable(),
  extraHoursEnabled: z.boolean(),
  vacationDaysPerYear: z
    .number()
    .min(0)
    .max(60)
    .refine((v) => Number.isInteger(v * 2), { error: 'must be a multiple of 0.5' }),
});

/**
 * New contract version for a member. Pay-type consistency is checked here; the vacation minimum
 * depends on legal rules the server owns, so it is checked there (`VACATION_BELOW_MINIMUM`, with
 * the minimum in `details`, see `vacationBelowMinimumDetailsSchema`).
 */
export const createContractRequestSchema = contractFieldsSchema.superRefine((c, ctx) => {
  const need = (ok: boolean, path: keyof typeof c, message: string): void => {
    if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
  };
  if (c.workingWeekdays !== null) {
    need(
      new Set(c.workingWeekdays).size === c.workingWeekdays.length &&
        c.workingWeekdays.length === c.workingDaysPerWeek,
      'workingWeekdays',
      'must be unique and as many as workingDaysPerWeek',
    );
  }
  if (c.payType === 'hourly') {
    need(c.hourlyRateCents !== null, 'hourlyRateCents', 'required for hourly pay');
    need(c.monthlySalaryCents === null, 'monthlySalaryCents', 'not allowed for hourly pay');
    need(!c.extraHoursEnabled, 'extraHoursEnabled', 'not allowed for hourly pay');
    need(c.extraHourlyRateCents === null, 'extraHourlyRateCents', 'not allowed for hourly pay');
  } else if (c.payType === 'fixed') {
    need(c.monthlySalaryCents !== null, 'monthlySalaryCents', 'required for fixed pay');
    need(c.hourlyRateCents === null, 'hourlyRateCents', 'not allowed for fixed pay');
    need(!c.extraHoursEnabled, 'extraHoursEnabled', 'not allowed for fixed pay');
    need(c.extraHourlyRateCents === null, 'extraHourlyRateCents', 'not allowed for fixed pay');
  } else {
    need(c.monthlySalaryCents !== null, 'monthlySalaryCents', 'required for fixed plus hourly pay');
    need(c.hourlyRateCents === null, 'hourlyRateCents', 'not allowed for fixed plus hourly pay');
    need(
      c.extraHoursEnabled === (c.extraHourlyRateCents !== null),
      'extraHourlyRateCents',
      'required exactly when extra hours are enabled',
    );
  }
});
export type CreateContractRequest = z.input<typeof createContractRequestSchema>;

/**
 * A contract version as returned by the API. Built from the unrefined base fields on purpose: the
 * pay fields (`hourlyRateCents`, `monthlySalaryCents`, `extraHourlyRateCents`) are `null` when the
 * caller lacks `payroll: view`, which the request's pay-type rules would reject.
 */
export const contractSchema = contractFieldsSchema.extend({
  id: uuidSchema,
  memberId: uuidSchema,
  validTo: isoDateSchema.nullable(),
  /** Warnings this client does not know yet are dropped. */
  warnings: droppingUnknown(z.array(contractWarningSchema), contractWarningSchema.options),
});
export type Contract = z.output<typeof contractSchema>;

/** Store-specific hourly rate that replaces the contract rate from `validFrom`. */
export const payOverrideSchema = z.object({
  memberId: uuidSchema,
  storeId: uuidSchema,
  hourlyRateCents: moneyCentsSchema.nullable(),
  validFrom: isoDateSchema,
});
export type PayOverride = z.output<typeof payOverrideSchema>;

/**
 * Result of the pay override lookup. Wrapped because a bare `null` body cannot be told apart from
 * an empty response (servers send nothing for `null`, and the client reads both as `{}`).
 */
export const payOverrideResultSchema = z.object({ payOverride: payOverrideSchema.nullable() });
export type PayOverrideResult = z.output<typeof payOverrideResultSchema>;

/** Body of the pay override upsert; the ids come from the path. */
export const putPayOverrideRequestSchema = payOverrideSchema.pick({
  hourlyRateCents: true,
  validFrom: true,
});
export type PutPayOverrideRequest = z.input<typeof putPayOverrideRequestSchema>;
