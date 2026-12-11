import { z } from 'zod';
import { isoDateSchema, moneyCentsSchema, uuidSchema } from './primitives.js';

export const employmentTypeSchema = z.enum([
  'full_time',
  'part_time',
  'minijob',
  'werkstudent',
  'apprentice',
  'other',
]);
export const payTypeSchema = z.enum(['hourly', 'fixed', 'fixed_plus_hourly']);
export type PayType = z.output<typeof payTypeSchema>;

export const contractWarningSchema = z.enum(['BELOW_MINIMUM_WAGE', 'MINIJOB_CAP_EXCEEDED']);

const contractFieldsSchema = z.object({
  type: employmentTypeSchema,
  validFrom: isoDateSchema,
  weeklyMinutes: z.number().int().min(0).max(3600),
  workingDaysPerWeek: z.number().int().min(1).max(6),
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
 * is checked server-side (`VACATION_BELOW_MINIMUM`) so the error can name the minimum.
 */
export const createContractRequestSchema = contractFieldsSchema.superRefine((c, ctx) => {
  const need = (ok: boolean, path: keyof typeof c, message: string): void => {
    if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
  };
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
  warnings: z.array(contractWarningSchema),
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

/** Body of the pay override upsert; the ids come from the path. */
export const putPayOverrideRequestSchema = payOverrideSchema.pick({
  hourlyRateCents: true,
  validFrom: true,
});
