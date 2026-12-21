import { z } from 'zod';
import { instantSchema, uuidSchema } from './primitives.js';
import { shiftTimeSchema } from './scheduling.js';
import { timezoneFormatSchema } from './stores.js';
import { clockStateSchema, kioskRejectCodeSchema, timeEventTypeSchema } from './time-tracking.js';

/** Authorization scheme of kiosk requests: `Authorization: Device <token>`. */
export const deviceAuthScheme = 'Device';

/** Business-wide clock code; the kiosk accepts 3 to 7 digits. */
export const clockCodeSchema = z.number().int().min(100).max(9_999_999);
/** Four-digit PIN. Accepted only in `kiosk.verify`, `kiosk.unpair` and `pin` event auth. */
export const kioskPinSchema = z.string().regex(/^\d{4}$/);
const pairingCodeText = z.string().regex(/^\d{6}$/);
const platformSchema = z.enum(['ios', 'android']);

export const kioskDeviceSchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema,
  name: z.string().min(1).max(60),
  platform: platformSchema.nullable(),
  status: z.enum(['pending', 'active', 'revoked']),
  pairedAt: instantSchema.nullable(),
  lastSeenAt: instantSchema.nullable(),
  revokedAt: instantSchema.nullable(),
  createdAt: instantSchema,
  createdBy: z.object({ memberId: uuidSchema, name: z.string() }),
});
export type KioskDevice = z.output<typeof kioskDeviceSchema>;

export const createPairingCodeRequestSchema = z.object({ name: z.string().trim().min(1).max(60) });
export const pairingCodeSchema = z.object({
  deviceId: uuidSchema,
  code: pairingCodeText,
  expiresAt: instantSchema,
});
export type PairingCode = z.output<typeof pairingCodeSchema>;

export const kioskPairRequestSchema = z.object({ code: pairingCodeText, platform: platformSchema });
export const kioskDeviceContextSchema = z.object({
  deviceId: uuidSchema,
  deviceName: z.string(),
  businessId: uuidSchema,
  businessName: z.string(),
  storeId: uuidSchema,
  storeName: z.string(),
  timezone: timezoneFormatSchema,
  serverTime: instantSchema,
});
export type KioskDeviceContext = z.output<typeof kioskDeviceContextSchema>;
export const kioskPairResponseSchema = z.object({
  deviceToken: z.string().min(40).max(200),
  device: kioskDeviceContextSchema,
});

export const kioskRosterSchema = z.object({
  members: z
    .array(z.object({ clockCode: clockCodeSchema, firstName: z.string(), state: clockStateSchema }))
    .max(500),
  generatedAt: instantSchema,
});
export type KioskRoster = z.output<typeof kioskRosterSchema>;

export const kioskVerifyRequestSchema = z.object({
  clockCode: clockCodeSchema,
  pin: kioskPinSchema,
});

/** Short-lived proof of a verified PIN; never contains or reveals the PIN. */
export const kioskWorkerSchema = z.object({
  memberId: uuidSchema,
  firstName: z.string(),
  state: clockStateSchema,
  since: instantSchema.nullable(),
  allowed: z.array(timeEventTypeSchema),
  todayShifts: z.array(z.object({ startTime: shiftTimeSchema, endTime: shiftTimeSchema })),
  ticket: z.string().min(1).max(512),
  ticketExpiresAt: instantSchema,
});
export type KioskWorker = z.output<typeof kioskWorkerSchema>;

export const kioskEventAuthSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ticket'), ticket: z.string().min(1).max(512) }),
  z.object({ kind: z.literal('pin'), clockCode: clockCodeSchema, pin: kioskPinSchema }),
]);

export const kioskEventSchema = z.object({
  /** UUIDv7 made on the tablet; the idempotency key. */
  id: uuidSchema,
  type: timeEventTypeSchema,
  occurredAt: instantSchema,
  offline: z.boolean(),
  auth: kioskEventAuthSchema,
});
export type KioskEvent = z.output<typeof kioskEventSchema>;

/**
 * Events recorded on the tablet. `sentAt` is the tablet's clock when the batch leaves; the server
 * applies `received_at - sentAt` to every event of the batch when it exceeds the drift tolerance,
 * so a tablet with a wrong clock still records the right instants (and the entry is flagged).
 */
export const kioskEventBatchSchema = z
  .object({ sentAt: instantSchema, events: z.array(kioskEventSchema).min(1).max(200) })
  .refine((batch) => new Set(batch.events.map((e) => e.id)).size === batch.events.length, {
    error: 'event ids must be unique',
    path: ['events'],
  });
export type KioskEventBatch = z.input<typeof kioskEventBatchSchema>;

export const kioskEventResultSchema = z.object({
  id: uuidSchema,
  status: z.enum(['accepted', 'duplicate', 'rejected', 'retry']),
  code: kioskRejectCodeSchema.nullable().catch(null),
  retryAfterSeconds: z.number().int().min(1).nullable(),
});
export type KioskEventResult = z.output<typeof kioskEventResultSchema>;

export const kioskEventBatchResultSchema = z.object({
  results: z.array(kioskEventResultSchema),
  serverTime: instantSchema,
  workers: z.array(
    z.object({
      clockCode: clockCodeSchema,
      state: clockStateSchema,
      since: instantSchema.nullable(),
    }),
  ),
});
export type KioskEventBatchResult = z.output<typeof kioskEventBatchResultSchema>;

/** A manager's clock code and PIN end the kiosk session on the tablet. */
export const kioskUnpairRequestSchema = kioskVerifyRequestSchema;

/** `details` of `KIOSK_LOCKED`. */
export const kioskLockedDetailsSchema = z.object({ retryAfterSeconds: z.number().int().min(1) });
export type KioskLockedDetails = z.output<typeof kioskLockedDetailsSchema>;
