import { z } from 'zod';
import { notificationSchema } from './notifications.js';
import { scheduleRunSchema } from './schedule-runs.js';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';
import { clockStateSchema } from './time-tracking.js';

/** Path of the WebSocket endpoint. */
export const realtimePath = '/v1/socket';

export const realtimeEvents = {
  notificationCreated: 'notification.created',
  shiftsChanged: 'shifts.changed',
  scheduleRunUpdated: 'schedule.run',
  timeStatus: 'time.status',
  subscribeStore: 'store.subscribe',
  unsubscribeStore: 'store.unsubscribe',
} as const;

export const notificationCreatedEventSchema = z.object({
  businessId: uuidSchema,
  notification: notificationSchema,
});
export type NotificationCreatedEvent = z.output<typeof notificationCreatedEventSchema>;

/**
 * Sent to subscribers of a store; clients refetch the listed dates. Releasing every future shift
 * of a member or changing a store's timezone can touch many days, so the bound is generous; a
 * server that needs more sends several events.
 */
export const shiftsChangedEventSchema = z.object({
  businessId: uuidSchema,
  storeId: uuidSchema,
  dates: z.array(isoDateSchema).min(1).max(400),
});
export type ShiftsChangedEvent = z.output<typeof shiftsChangedEventSchema>;

/** Body of `store.subscribe` and `store.unsubscribe`. */
export const storeSubscriptionSchema = z.object({ businessId: uuidSchema, storeId: uuidSchema });
export type StoreSubscription = z.output<typeof storeSubscriptionSchema>;

/** Sent to subscribers of a store whenever a schedule run changes status or progress. */
export const scheduleRunUpdatedEventSchema = z.object({
  businessId: uuidSchema,
  storeId: uuidSchema,
  run: scheduleRunSchema.pick({
    id: true,
    status: true,
    progress: true,
    from: true,
    to: true,
    errorCode: true,
  }),
});
export type ScheduleRunUpdatedEvent = z.output<typeof scheduleRunUpdatedEventSchema>;

/** Sent to subscribers of a store when members clock in, pause, resume or clock out. */
export const timeStatusEventSchema = z.object({
  businessId: uuidSchema,
  storeId: uuidSchema,
  date: isoDateSchema,
  members: z
    .array(
      z.object({ memberId: uuidSchema, state: clockStateSchema, since: instantSchema.nullable() }),
    )
    .min(1)
    .max(200),
});
export type TimeStatusEvent = z.output<typeof timeStatusEventSchema>;
