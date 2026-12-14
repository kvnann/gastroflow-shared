import { daysBetween, laborRulesFor, minutesOfDay } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { isoDateSchema, localTimeSchema, uuidSchema } from './primitives.js';

const { adult: adultRules } = laborRulesFor('DE', '2026-01-01');
const lastBreak = adultRules.breaks[adultRules.breaks.length - 1];
if (!lastBreak) throw new Error('labor rule set has no break steps');
/** Longest shift the rules allow: the daily work limit plus the largest mandatory break. */
const maxShiftBoundMinutes = adultRules.maxDailyMinutes + lastBreak.minBreak;

/** ISO weekday, 1 (Monday) to 7 (Sunday). */
export const weekdaySchema = z.number().int().min(1).max(7);

/** Wall-clock time on the 5-minute grid used for shifts and staffing windows. */
export const shiftTimeSchema = localTimeSchema.refine((time) => minutesOfDay(time) % 5 === 0, {
  error: 'must be a multiple of 5 minutes',
});

export const claimModeSchema = z.enum(['instant', 'approval']);
export type ClaimMode = z.infer<typeof claimModeSchema>;

/** Opening hours of one weekday; `closes` at or before `opens` means the next day. */
export const openingHoursSchema = z
  .array(z.object({ weekday: weekdaySchema, opens: shiftTimeSchema, closes: shiftTimeSchema }))
  .max(14);

export const schedulingSettingsSchema = z.object({
  storeId: uuidSchema,
  openingHours: openingHoursSchema,
  minShiftMinutes: z.number().int().min(60).max(480),
  maxShiftMinutes: z.number().int().min(120).max(maxShiftBoundMinutes),
  restMinutes: z.number().int().min(adultRules.restMinutes.min).max(adultRules.restMinutes.max),
  claimMode: claimModeSchema,
  version: z.number().int().min(0),
});
export type SchedulingSettings = z.output<typeof schedulingSettingsSchema>;

/** Settings a store has until a manager saves its own. */
export const defaultSchedulingSettings = {
  openingHours: [],
  minShiftMinutes: 240,
  maxShiftMinutes: maxShiftBoundMinutes,
  restMinutes: adultRules.restMinutes.default,
  claimMode: 'approval',
  version: 0,
} as const satisfies Omit<SchedulingSettings, 'storeId'>;

export const putSchedulingSettingsRequestSchema = schedulingSettingsSchema
  .omit({ storeId: true })
  .refine((settings) => settings.maxShiftMinutes >= settings.minShiftMinutes, {
    error: 'maxShiftMinutes must not be below minShiftMinutes',
    path: ['maxShiftMinutes'],
  });
export type PutSchedulingSettingsRequest = z.input<typeof putSchedulingSettingsRequestSchema>;

const staffingWindowObject = z.object({
  startTime: shiftTimeSchema,
  endTime: shiftTimeSchema,
  headcount: z.number().int().min(1).max(50),
  description: z.string().min(1).max(120).nullable(),
});

const endsAfterStart = {
  check: (window: { startTime: string; endTime: string }) => window.endTime !== window.startTime,
  error: 'endTime must differ from startTime',
  path: ['endTime'],
};

export const staffingWindowSchema = staffingWindowObject.refine(endsAfterStart.check, {
  error: endsAfterStart.error,
  path: endsAfterStart.path,
});
export type StaffingWindow = z.output<typeof staffingWindowSchema>;

interface Span {
  startTime: string;
  endTime: string;
}

function span(window: Span): [number, number] {
  const start = minutesOfDay(window.startTime);
  const end = minutesOfDay(window.endTime);
  return [start, end <= start ? end + 1440 : end];
}

// Windows touching end to start are fine. The day is treated as a circle so a window running past
// midnight also blocks the early hours of the same weekday, as the planning grid shows them.
function overlaps(windows: readonly Span[]): boolean {
  const spans = windows.map(span);
  return spans.some(([start, end], i) =>
    spans
      .slice(i + 1)
      .some(([otherStart, otherEnd]) =>
        [-1440, 0, 1440].some((shift) => start < otherEnd + shift && otherStart + shift < end),
      ),
  );
}

export const staffingRequirementSchema = staffingWindowObject
  .extend({ id: uuidSchema, weekday: weekdaySchema })
  .refine(endsAfterStart.check, { error: endsAfterStart.error, path: endsAfterStart.path });
export type StaffingRequirement = z.output<typeof staffingRequirementSchema>;

export const replaceStaffingRequirementsRequestSchema = z
  .object({
    items: z
      .array(
        staffingWindowObject
          .extend({ weekday: weekdaySchema })
          .refine(endsAfterStart.check, { error: endsAfterStart.error, path: endsAfterStart.path }),
      )
      .max(200),
  })
  .refine(
    ({ items }) =>
      [...new Set(items.map((item) => item.weekday))].every(
        (weekday) => !overlaps(items.filter((item) => item.weekday === weekday)),
      ),
    { error: 'staffing windows of one weekday must not overlap', path: ['items'] },
  );
export type ReplaceStaffingRequirementsRequest = z.input<
  typeof replaceStaffingRequirementsRequestSchema
>;

export const staffingExceptionModeSchema = z.enum(['replace', 'closed']);

const staffingExceptionBody = z.object({
  mode: staffingExceptionModeSchema,
  items: z.array(staffingWindowSchema).max(20),
  note: z.string().max(200).nullable(),
});

function validException(exception: z.output<typeof staffingExceptionBody>): boolean {
  if (exception.mode === 'closed') return exception.items.length === 0;
  return !overlaps(exception.items);
}
const exceptionIssue = {
  error: 'closed days have no windows and windows must not overlap',
  path: ['items'],
};

export const staffingExceptionSchema = staffingExceptionBody
  .extend({ id: uuidSchema, date: isoDateSchema })
  .refine(validException, exceptionIssue);
export type StaffingException = z.output<typeof staffingExceptionSchema>;

export const putStaffingExceptionRequestSchema = staffingExceptionBody.refine(
  validException,
  exceptionIssue,
);
export type PutStaffingExceptionRequest = z.input<typeof putStaffingExceptionRequestSchema>;

/** `from` and `to` (both inclusive) with `from <= to` spanning at most `maxDays` days. */
export function dateRangeQuerySchema(maxDays: number) {
  return z
    .object({ from: isoDateSchema, to: isoDateSchema })
    .refine(({ from, to }) => from <= to, { error: 'from must not be after to', path: ['to'] })
    .refine(({ from, to }) => from > to || daysBetween(from, to) + 1 <= maxDays, {
      error: `range must not exceed ${String(maxDays)} days`,
      path: ['to'],
    });
}
