import { daysBetween } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';
import { claimModeSchema } from './scheduling.js';
import { laborViolationListSchema, shiftSchema } from './shifts.js';

export const claimStatusSchema = z.enum(['pending', 'approved', 'rejected', 'auto', 'withdrawn']);
export type ClaimStatus = z.infer<typeof claimStatusSchema>;

export const shiftClaimSchema = z.object({
  id: uuidSchema,
  shiftId: uuidSchema,
  storeId: uuidSchema,
  claimant: z.object({ memberId: uuidSchema, firstName: z.string(), lastName: z.string() }),
  status: claimStatusSchema,
  reason: z.string().nullable(),
  createdAt: instantSchema,
  decidedAt: instantSchema.nullable(),
  decidedBy: z.object({ memberId: uuidSchema, name: z.string() }).nullable(),
  shift: shiftSchema,
});
export type ShiftClaim = z.output<typeof shiftClaimSchema>;

export const openShiftSchema = z.object({
  shift: shiftSchema,
  claimable: z.boolean(),
  blockers: laborViolationListSchema,
  myClaim: z.object({ id: uuidSchema, status: claimStatusSchema }).nullable(),
});
export type OpenShift = z.output<typeof openShiftSchema>;

export const openShiftListSchema = z.object({
  claimMode: claimModeSchema,
  items: z.array(openShiftSchema),
});
export type OpenShiftList = z.output<typeof openShiftListSchema>;

/** Range defaults to today through today + 27 on the server. */
export const openShiftsQuerySchema = z
  .object({ from: isoDateSchema.optional(), to: isoDateSchema.optional() })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    error: 'from must not be after to',
    path: ['to'],
  })
  .refine(
    ({ from, to }) => from === undefined || to === undefined || daysBetween(from, to) + 1 <= 42,
    { error: 'range must not exceed 42 days', path: ['to'] },
  );

export const claimListQuerySchema = z.object({
  status: claimStatusSchema.default('pending'),
});

export const rejectClaimRequestSchema = z.object({ reason: z.string().min(1).max(200).nullable() });
export type RejectClaimRequest = z.input<typeof rejectClaimRequestSchema>;
