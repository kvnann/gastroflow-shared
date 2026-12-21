import {
  creditKinds,
  payComponents,
  payrollWarningCodes,
  surchargeKinds,
} from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { employmentTypeSchema, payTypeSchema } from './employment.js';
import { droppingUnknown } from './forward-compatible.js';
import {
  instantSchema,
  isoDateSchema,
  localTimeSchema,
  moneyCentsSchema,
  uuidSchema,
} from './primitives.js';
import { monthSchema } from './time-tracking.js';

export const personnelNumberSchema = z.number().int().min(1).max(99_999);

/** Percentages are basis points: `2500` is 25 %. */
export const basisPointsSchema = z.number().int().min(1).max(30000);

/** Hourly rates are capped so that every payroll product stays a safe integer. */
export const rateCentsSchema = moneyCentsSchema.max(1_000_000);

export const surchargeKindSchema = z.enum(surchargeKinds);
export type SurchargeKindValue = z.output<typeof surchargeKindSchema>;

const monthDaySchema = z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);

/**
 * One surcharge rule of a store. Night rules apply every day in their window (which may cross
 * midnight); day rules (`sunday`, `holiday`, `special_day`) apply on their date within the window
 * and may carry to the next day until `carryUntil`.
 */
export const surchargeRuleSchema = z
  .object({
    kind: surchargeKindSchema,
    basisPoints: basisPointsSchema,
    startTime: localTimeSchema,
    endTime: localTimeSchema,
    monthDay: monthDaySchema.nullable(),
    carryUntil: localTimeSchema.nullable(),
    onlyIfStartedBeforeMidnight: z.boolean(),
  })
  .superRefine((r, ctx) => {
    const need = (ok: boolean, path: keyof typeof r, message: string): void => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
    };
    need(
      (r.monthDay !== null) === (r.kind === 'special_day'),
      'monthDay',
      'set exactly for special_day',
    );
    need(r.carryUntil === null || r.kind !== 'night', 'carryUntil', 'only for day kinds');
    need(
      !r.onlyIfStartedBeforeMidnight || r.kind === 'night',
      'onlyIfStartedBeforeMidnight',
      'only for night',
    );
    if (r.kind !== 'night') {
      need(
        r.endTime > r.startTime || r.endTime === '00:00',
        'endTime',
        'must be after startTime or 00:00',
      );
    }
  });
export type SurchargeRule = z.output<typeof surchargeRuleSchema>;

/** `version` 0 means the store never saved rules (no surcharges are paid). */
export const surchargeRuleSetSchema = z.object({
  storeId: uuidSchema,
  rules: z.array(z.intersection(surchargeRuleSchema, z.object({ id: uuidSchema }))),
  version: z.number().int().min(0),
});
export type SurchargeRuleSet = z.output<typeof surchargeRuleSetSchema>;

export const putSurchargeRulesRequestSchema = z.object({
  rules: z.array(surchargeRuleSchema).max(40),
  version: z.number().int().min(0),
});

export const payComponentSchema = z.enum(payComponents);
export const payrollWarningCodeSchema = z.enum(payrollWarningCodes);
export const creditKindSchema = z.enum(creditKinds);

export const payrollWarningSchema = z.object({
  code: payrollWarningCodeSchema,
  details: z.record(z.string(), z.union([z.number(), z.string(), z.array(z.string())])).nullable(),
});
export type PayrollWarningValue = z.output<typeof payrollWarningSchema>;

/** Warning list that drops codes added by a newer server. */
const payrollWarningListSchema = droppingUnknown(z.array(payrollWarningSchema), {
  code: payrollWarningCodes,
});

export const payrollItemSchema = z.object({
  component: payComponentSchema,
  componentKey: z.string().max(60),
  minutes: z.number().int().min(0).nullable(),
  rateCents: rateCentsSchema.nullable(),
  basisPoints: basisPointsSchema.nullable(),
  /**
   * Integer cents, rounded half up once per item (one component at one rate):
   * `minutes × rate / 60`, surcharges `minutes × rate × basisPoints / 600 000`. Line gross is the
   * sum of its items; member and business totals are sums of lines and are never re-rounded.
   */
  amountCents: moneyCentsSchema,
  taxFreeCents: moneyCentsSchema.nullable(),
  contractId: uuidSchema.nullable(),
});
export type PayrollItemValue = z.output<typeof payrollItemSchema>;

export const payrollCreditSchema = z.object({
  kind: creditKindSchema,
  date: isoDateSchema,
  minutes: z.number().int().min(0),
  source: z.enum(['shift', 'average']),
  absenceId: uuidSchema.nullable(),
});

const minutesSchema = z.number().int().min(0);
const kindMinutes = <const K extends readonly string[]>(keys: K) =>
  z.object(
    Object.fromEntries(keys.map((k) => [k, minutesSchema])) as Record<
      K[number],
      typeof minutesSchema
    >,
  );

export const payrollLineSchema = z
  .object({
    memberId: uuidSchema,
    storeId: uuidSchema,
    home: z.boolean(),
    employmentType: employmentTypeSchema.nullable(),
    payType: payTypeSchema.nullable(),
    plannedMinutes: minutesSchema,
    workedMinutes: minutesSchema,
    paidMinutes: minutesSchema,
    plannedPaidMinutes: minutesSchema,
    approvedUnplannedMinutes: minutesSchema,
    pendingUnplannedMinutes: minutesSchema,
    surchargeMinutes: kindMinutes(surchargeKinds),
    creditMinutes: kindMinutes(creditKinds),
    credits: z.array(payrollCreditSchema),
    targetMinutes: z.number().int().min(0).nullable(),
    countedMinutes: z.number().int().min(0).nullable(),
    differenceMinutes: z.number().int().nullable(),
    items: z.array(payrollItemSchema),
    grossCents: moneyCentsSchema,
    taxFreeCents: moneyCentsSchema,
    warnings: payrollWarningListSchema,
    member: z.object({
      firstName: z.string(),
      lastName: z.string(),
      personnelNumber: personnelNumberSchema.nullable(),
    }),
  })
  .superRefine((line, ctx) => {
    const gross = line.items.reduce((sum, item) => sum + item.amountCents, 0);
    if (line.grossCents !== gross) {
      ctx.addIssue({
        code: 'custom',
        path: ['grossCents'],
        message: 'must equal the sum of the items',
      });
    }
    const taxFree = line.items.reduce((sum, item) => sum + (item.taxFreeCents ?? 0), 0);
    if (line.taxFreeCents !== taxFree) {
      ctx.addIssue({
        code: 'custom',
        path: ['taxFreeCents'],
        message: 'must equal the sum of the items',
      });
    }
  });
export type PayrollLineValue = z.output<typeof payrollLineSchema>;

/** An unknown status fails loudly: money must never be shown under a wrong status. */
export const payrollRunStatusSchema = z.enum([
  'draft',
  'finalized',
  'exported',
  'superseded',
  'discarded',
]);
export type PayrollRunStatus = z.output<typeof payrollRunStatusSchema>;

const actorSchema = z.object({ memberId: uuidSchema, name: z.string() });

export const payrollRunSchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema,
  month: monthSchema,
  status: payrollRunStatusSchema,
  version: z.number().int().min(1),
  /**
   * The inputs changed after this run was calculated. A finalized run never changes: create a
   * correction run.
   */
  stale: z.boolean(),
  surchargeRulesSet: z.boolean(),
  calculatedAt: instantSchema,
  calculatedBy: actorSchema,
  finalizedAt: instantSchema.nullable(),
  finalizedBy: actorSchema.nullable(),
  supersedesRunId: uuidSchema.nullable(),
  supersededByRunId: uuidSchema.nullable(),
  lineCount: minutesSchema,
  warningCount: minutesSchema,
  totals: z.object({
    grossCents: moneyCentsSchema,
    paidMinutes: minutesSchema,
    creditMinutes: minutesSchema,
    surchargeCents: moneyCentsSchema,
    taxFreeCents: moneyCentsSchema,
  }),
  retainUntil: isoDateSchema,
});
export type PayrollRun = z.output<typeof payrollRunSchema>;

export const payrollRunDetailSchema = payrollRunSchema.extend({
  lines: z.array(payrollLineSchema),
});
export type PayrollRunDetail = z.output<typeof payrollRunDetailSchema>;

export const payrollMonthQuerySchema = z.object({ month: monthSchema });

/** Newest first; discarded runs are omitted. */
export const payrollRunListSchema = z.object({
  month: monthSchema,
  monthLocked: z.boolean(),
  runs: z.array(payrollRunSchema),
});
export type PayrollRunList = z.output<typeof payrollRunListSchema>;

export const calculatePayrollRequestSchema = z.object({ month: monthSchema });
export const finalizePayrollRunRequestSchema = z.object({ version: z.number().int().min(1) });

export const payrollExportFormatSchema = z.enum(['csv', 'pdf', 'datev']);
export type PayrollExportFormat = z.output<typeof payrollExportFormatSchema>;

/** An export exists only once its file is stored. */
export const payrollExportSchema = z.object({
  id: uuidSchema,
  runId: uuidSchema,
  format: payrollExportFormatSchema,
  fileName: z.string().max(120),
  byteSize: z.number().int().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  createdAt: instantSchema,
  createdBy: actorSchema,
});
export type PayrollExport = z.output<typeof payrollExportSchema>;

export const createPayrollExportRequestSchema = z.object({ format: payrollExportFormatSchema });

/** The URL is valid for 60 seconds: open it once, never store it. */
export const payrollDownloadSchema = z.object({ url: z.url(), expiresAt: instantSchema });
export type PayrollDownload = z.output<typeof payrollDownloadSchema>;

const memberNameSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  personnelNumber: personnelNumberSchema.nullable(),
});

export const payrollSummarySchema = z.object({
  month: monthSchema,
  stores: z.array(
    z.object({
      storeId: uuidSchema,
      storeName: z.string(),
      runId: uuidSchema.nullable(),
      status: payrollRunStatusSchema.nullable(),
      monthLocked: z.boolean(),
    }),
  ),
  members: z.array(
    z.object({
      memberId: uuidSchema,
      homeStoreId: uuidSchema,
      grossCents: moneyCentsSchema,
      paidMinutes: minutesSchema,
      creditMinutes: minutesSchema,
      targetMinutes: z.number().int().min(0).nullable(),
      countedMinutes: minutesSchema,
      differenceMinutes: z.number().int().nullable(),
      storeGross: z.array(z.object({ storeId: uuidSchema, grossCents: moneyCentsSchema })),
      warnings: payrollWarningListSchema,
      member: memberNameSchema,
    }),
  ),
  totals: z.object({
    grossCents: moneyCentsSchema,
    paidMinutes: minutesSchema,
    creditMinutes: minutesSchema,
  }),
});
export type PayrollSummary = z.output<typeof payrollSummarySchema>;

export const wageTypeTransferSchema = z.enum(['hours', 'amount']);

export const wageTypeMappingSchema = z.object({
  componentKey: z.string().min(1).max(60),
  wageType: z.number().int().min(1).max(9999),
  transfer: wageTypeTransferSchema,
});
export type WageTypeMapping = z.output<typeof wageTypeMappingSchema>;

const defaultMapping = (
  componentKey: string,
  wageType: number,
  transfer: 'hours' | 'amount',
): Readonly<WageTypeMapping> => Object.freeze({ componentKey, wageType, transfer });

/** Product placeholders (not legal values); a business must save its real wage types once. */
export const defaultWageTypeMappings: readonly Readonly<WageTypeMapping>[] = Object.freeze([
  defaultMapping('base', 1000, 'hours'),
  defaultMapping('salary', 2000, 'amount'),
  defaultMapping('extra_hours', 1100, 'hours'),
  defaultMapping('vacation_credit', 1200, 'hours'),
  defaultMapping('sick_credit', 1300, 'hours'),
  defaultMapping('holiday_credit', 1400, 'hours'),
  defaultMapping('other_paid_credit', 1500, 'hours'),
  defaultMapping('surcharge:night:2500', 1600, 'amount'),
  defaultMapping('surcharge:night:4000', 1610, 'amount'),
  defaultMapping('surcharge:sunday:5000', 1620, 'amount'),
  defaultMapping('surcharge:holiday:12500', 1630, 'amount'),
  defaultMapping('surcharge:special_day:15000', 1640, 'amount'),
  defaultMapping('surcharge:special_day:12500', 1650, 'amount'),
]);

export const payrollSettingsSchema = z
  .object({
    datevConsultantNumber: z.number().int().min(1000).max(9_999_999).nullable(),
    datevClientNumber: z.number().int().min(1).max(99_999).nullable(),
    wageTypes: z.array(wageTypeMappingSchema).max(100),
    confirmedAt: instantSchema.nullable(),
    version: z.number().int().min(0),
  })
  .superRefine((settings, ctx) => {
    const keys = settings.wageTypes.map((m) => m.componentKey);
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['wageTypes'],
        message: 'component keys must be unique',
      });
    }
    if (settings.wageTypes.some((m) => m.componentKey === 'salary' && m.transfer !== 'amount')) {
      ctx.addIssue({
        code: 'custom',
        path: ['wageTypes'],
        message: 'salary has no minutes: use amount',
      });
    }
  });
export type PayrollSettings = z.output<typeof payrollSettingsSchema>;

/** Saving sets `confirmedAt`. */
export const putPayrollSettingsRequestSchema = z
  .object({
    datevConsultantNumber: z.number().int().min(1000).max(9_999_999).nullable(),
    datevClientNumber: z.number().int().min(1).max(99_999).nullable(),
    wageTypes: z.array(wageTypeMappingSchema).max(100),
    version: z.number().int().min(0),
  })
  .superRefine((settings, ctx) => {
    const parsed = payrollSettingsSchema.safeParse({ ...settings, confirmedAt: null });
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    }
  });

export const personnelNumberListSchema = z.object({
  members: z.array(
    z.object({
      memberId: uuidSchema,
      firstName: z.string(),
      lastName: z.string(),
      status: z.enum(['active', 'left']),
      personnelNumber: personnelNumberSchema.nullable(),
    }),
  ),
});

export const putPersonnelNumbersRequestSchema = z
  .object({
    numbers: z
      .array(z.object({ memberId: uuidSchema, personnelNumber: personnelNumberSchema.nullable() }))
      .max(1000),
  })
  .refine(
    ({ numbers }) => {
      const set = numbers.flatMap((n) => (n.personnelNumber === null ? [] : [n.personnelNumber]));
      return new Set(set).size === set.length;
    },
    { error: 'personnel numbers must be unique', path: ['numbers'] },
  );
