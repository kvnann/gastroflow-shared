import { z } from 'zod';
import { droppingUnknown } from './forward-compatible.js';
import { cursorPageSchema, pageLimitSchema } from './pagination.js';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';
import { absenceTypeSchema } from './absences.js';
import { shiftTimeSchema } from './scheduling.js';

export const notificationTypes = [
  'shift_plan.published',
  'shift.assigned',
  'shift.changed',
  'shift.unassigned',
  'shift.cancelled',
  'shift_claim.created',
  'shift_claim.approved',
  'shift_claim.rejected',
  'availability_request.opened',
  'availability_request.reminder',
  'absence.requested',
  'absence.approved',
  'absence.rejected',
  'absence.recorded',
  'absence.cancelled',
  'schedule_run.finished',
  'time_correction.created',
] as const;
export type NotificationType = (typeof notificationTypes)[number];

const storeRef = { storeId: uuidSchema, storeName: z.string() };
const slot = { date: isoDateSchema, startTime: shiftTimeSchema, endTime: shiftTimeSchema };

const planPublishedPayload = z.object({
  ...storeRef,
  weekStarts: z.array(isoDateSchema),
  shiftCount: z.number().int().min(0),
});
const shiftPayload = z.object({
  ...storeRef,
  shiftId: uuidSchema,
  ...slot,
  previous: z.object(slot).nullable(),
});
const claimCreatedPayload = z.object({
  ...storeRef,
  claimId: uuidSchema,
  shiftId: uuidSchema,
  ...slot,
  claimantName: z.string(),
});
const claimDecidedPayload = z.object({
  ...storeRef,
  claimId: uuidSchema,
  shiftId: uuidSchema,
  ...slot,
});
/** `taken`: another claim was approved for the shift; `manager`: a manager rejected it, optionally with a reason. */
export const claimRejectionCodeSchema = z.enum(['taken', 'manager']);
export type ClaimRejectionCode = z.output<typeof claimRejectionCodeSchema>;
const claimRejectedPayload = claimDecidedPayload.extend({
  reasonCode: claimRejectionCodeSchema,
  reason: z.string().nullable(),
});

const availabilityRequestPayload = z.object({
  ...storeRef,
  requestId: uuidSchema,
  from: isoDateSchema,
  to: isoDateSchema,
  deadline: instantSchema,
});
const absenceRef = {
  ...storeRef,
  absenceId: uuidSchema,
  type: absenceTypeSchema,
  from: isoDateSchema,
  to: isoDateSchema,
};
const absenceRequestedPayload = z.object({ ...absenceRef, memberName: z.string() });
const absenceDecidedPayload = z.object({ ...absenceRef, reason: z.string().nullable() });
const scheduleRunFinishedPayload = z.object({
  ...storeRef,
  runId: uuidSchema,
  status: z.enum(['succeeded', 'failed']),
  from: isoDateSchema,
  to: isoDateSchema,
  coveragePermille: z.number().int().min(0).max(1000).nullable(),
  openShiftCount: z.number().int().min(0).nullable(),
});

const timeCorrectionCreatedPayload = z.object({
  ...storeRef,
  correctionId: uuidSchema,
  memberName: z.string(),
  workDate: isoDateSchema,
  postLock: z.boolean(),
  reason: z.string(),
});

function notificationOf<T extends NotificationType, P extends z.ZodType>(type: T, payload: P) {
  return z.object({
    id: uuidSchema,
    type: z.literal(type),
    createdAt: instantSchema,
    readAt: instantSchema.nullable(),
    payload,
  });
}

/** An in-app notification; the payload is a snapshot taken when it was sent. */
export const notificationSchema = z.discriminatedUnion('type', [
  notificationOf('shift_plan.published', planPublishedPayload),
  notificationOf('shift.assigned', shiftPayload),
  notificationOf('shift.changed', shiftPayload),
  notificationOf('shift.unassigned', shiftPayload),
  notificationOf('shift.cancelled', shiftPayload),
  notificationOf('shift_claim.created', claimCreatedPayload),
  notificationOf('shift_claim.approved', claimDecidedPayload),
  notificationOf('shift_claim.rejected', claimRejectedPayload),
  notificationOf('availability_request.opened', availabilityRequestPayload),
  notificationOf('availability_request.reminder', availabilityRequestPayload),
  notificationOf('absence.requested', absenceRequestedPayload),
  notificationOf('absence.approved', absenceDecidedPayload),
  notificationOf('absence.rejected', absenceDecidedPayload),
  notificationOf('absence.recorded', absenceDecidedPayload),
  notificationOf('absence.cancelled', absenceDecidedPayload),
  notificationOf('schedule_run.finished', scheduleRunFinishedPayload),
  notificationOf('time_correction.created', timeCorrectionCreatedPayload),
]);
export type Notification = z.output<typeof notificationSchema>;

/** Payload of one notification type. */
export type NotificationPayload<T extends NotificationType> = Extract<
  Notification,
  { type: T }
>['payload'];

/**
 * `data` of a push message. `type` is a plain string so that clients still route notification
 * types they do not know yet to the inbox.
 */
export const pushDataSchema = z.object({
  businessId: uuidSchema,
  storeId: uuidSchema.nullable(),
  type: z.string(),
  shiftId: uuidSchema.nullable(),
  notificationId: uuidSchema,
  /** Plan week a tap should open, when the notification concerns one. */
  date: isoDateSchema.nullable().optional(),
});
export type PushData = z.output<typeof pushDataSchema>;

/** One page of notifications; types this client does not know yet are dropped. */
export const notificationPageSchema = z.object({
  ...cursorPageSchema(z.unknown()).shape,
  items: droppingUnknown(z.array(notificationSchema), { type: notificationTypes }),
});
export type NotificationPage = z.output<typeof notificationPageSchema>;

export const notificationListQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .or(z.boolean())
    .optional(),
  cursor: z.string().optional(),
  limit: pageLimitSchema,
});
export type NotificationListQuery = z.input<typeof notificationListQuerySchema>;

export const markNotificationsReadRequestSchema = z.union([
  z.object({ ids: z.array(uuidSchema).min(1).max(100) }),
  z.object({ all: z.literal(true) }),
]);
export type MarkNotificationsReadRequest = z.input<typeof markNotificationsReadRequestSchema>;

export const markNotificationsReadResponseSchema = z.object({ updated: z.number().int().min(0) });

export const unreadCountSchema = z.object({ count: z.number().int().min(0) });

/** Per user; `email: 'fallback'` sends mail only when the user has no push token. */
export const notificationPreferencesSchema = z.object({
  push: z.boolean(),
  email: z.enum(['fallback', 'always', 'never']),
});
export type NotificationPreferences = z.output<typeof notificationPreferencesSchema>;

export const defaultNotificationPreferences = {
  push: true,
  email: 'fallback',
} as const satisfies NotificationPreferences;

export const pushPlatformSchema = z.enum(['ios', 'android']);

const pushTokenSchema = z.string().regex(/^Expo(nent)?PushToken\[[^\]\s]{1,180}\]$/);

export const registerPushTokenRequestSchema = z.object({
  token: pushTokenSchema,
  platform: pushPlatformSchema,
});
export type RegisterPushTokenRequest = z.input<typeof registerPushTokenRequestSchema>;

export const unregisterPushTokenRequestSchema = z.object({ token: pushTokenSchema });
