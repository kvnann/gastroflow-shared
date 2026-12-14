import { z } from 'zod';
import { notificationSchema } from './notifications.js';
import { isoDateSchema, uuidSchema } from './primitives.js';

/** Path of the WebSocket endpoint. */
export const realtimePath = '/v1/socket';

export const realtimeEvents = {
  notificationCreated: 'notification.created',
  shiftsChanged: 'shifts.changed',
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
