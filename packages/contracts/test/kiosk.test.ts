import { describe, expect, test } from 'vitest';
import {
  allEndpoints,
  apiErrorSchema,
  clockCodeSchema,
  createPairingCodeRequestSchema,
  endpoints,
  kioskEventAuthSchema,
  kioskEventBatchSchema,
  kioskEventResultSchema,
  kioskPairRequestSchema,
  kioskPinSchema,
  kioskWorkerSchema,
  kioskDeviceSchema,
  pairingCodeSchema,
  kioskLockedDetailsSchema,
} from '../src/index.js';

const id = '0190b3a0-7c1e-7d2a-8f4b-1a2b3c4d5e6f';
const event = (n: number, extra: object = {}) => ({
  id: `0190b3a0-7c1e-7d2a-8f4b-1a2b3c4d5e${String(n).padStart(2, '0')}`,
  type: 'start',
  occurredAt: '2026-12-14T08:00:00Z',
  offline: false,
  auth: { kind: 'ticket', ticket: 't' },
  ...extra,
});

describe('kiosk contracts', () => {
  test.each([
    ['0123', true],
    ['1234', true],
    ['123', false],
    ['12345', false],
    ['12a4', false],
    ['', false],
  ])('pin %j', (pin, ok) => {
    expect(kioskPinSchema.safeParse(pin).success).toBe(ok);
  });

  test.each([
    [99, false],
    [100, true],
    [9_999_999, true],
    [10_000_000, false],
    [100.5, false],
  ])('clock code %j', (code, ok) => {
    expect(clockCodeSchema.safeParse(code).success).toBe(ok);
  });

  test.each([
    ['123456', true],
    ['12345', false],
    ['1234567', false],
    ['12345a', false],
  ])('pairing code %j', (code, ok) => {
    expect(kioskPairRequestSchema.safeParse({ code, platform: 'ios' }).success).toBe(ok);
    expect(
      pairingCodeSchema.safeParse({ deviceId: id, code, expiresAt: '2026-12-14T08:10:00Z' })
        .success,
    ).toBe(ok);
  });

  test('a pairing request names a platform', () => {
    expect(kioskPairRequestSchema.safeParse({ code: '123456', platform: 'web' }).success).toBe(
      false,
    );
    expect(createPairingCodeRequestSchema.safeParse({ name: '  ' }).success).toBe(false);
  });

  test('event batches', () => {
    expect(
      kioskEventBatchSchema.safeParse({ sentAt: '2026-12-14T08:00:00Z', events: [] }).success,
    ).toBe(false);
    expect(
      kioskEventBatchSchema.safeParse({
        sentAt: '2026-12-14T08:00:00Z',
        events: [event(1), event(2)],
      }).success,
    ).toBe(true);
    expect(
      kioskEventBatchSchema.safeParse({
        sentAt: '2026-12-14T08:00:00Z',
        events: [event(1), event(1)],
      }).success,
    ).toBe(false);
    const unique = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        event(0, { id: `0190b3a0-7c1e-7d2a-8f4b-${String(i).padStart(12, '0')}` }),
      );
    const sentAt = '2026-12-14T08:00:00Z';
    expect(kioskEventBatchSchema.safeParse({ sentAt, events: unique(200) }).success).toBe(true);
    expect(kioskEventBatchSchema.safeParse({ sentAt, events: unique(201) }).success).toBe(false);
  });

  test('event auth', () => {
    expect(kioskEventAuthSchema.safeParse({ kind: 'ticket' }).success).toBe(false);
    expect(
      kioskEventAuthSchema.safeParse({ kind: 'pin', clockCode: 100, pin: '0000' }).success,
    ).toBe(true);
    expect(kioskEventAuthSchema.safeParse({ kind: 'pin', clockCode: 100 }).success).toBe(false);
    expect(kioskEventAuthSchema.safeParse({ kind: 'other' }).success).toBe(false);
  });

  test('an unknown reject code reads as null', () => {
    const base = { id, status: 'rejected', retryAfterSeconds: null };
    expect(kioskEventResultSchema.parse({ ...base, code: 'FUTURE' }).code).toBeNull();
    expect(kioskEventResultSchema.parse({ ...base, code: 'LOCKED' }).code).toBe('LOCKED');
    expect(kioskEventResultSchema.parse({ ...base, code: null }).code).toBeNull();
  });

  test('responses never carry a pin', () => {
    const worker = {
      memberId: id,
      firstName: 'Mia',
      state: 'out',
      since: null,
      allowed: ['start'],
      todayShifts: [{ startTime: '09:00', endTime: '17:00' }],
      ticket: 'abc',
      ticketExpiresAt: '2026-12-14T08:01:00Z',
    };
    expect(Object.keys(kioskWorkerSchema.parse({ ...worker, pin: '1234' }))).not.toContain('pin');
  });

  test('a device list keeps working with a status of a newer server only through the device schema', () => {
    const device = {
      id,
      storeId: id,
      name: 'Tresen',
      platform: null,
      status: 'pending',
      pairedAt: null,
      lastSeenAt: null,
      revokedAt: null,
      createdAt: '2026-12-14T08:00:00Z',
      createdBy: { memberId: id, name: 'Mia Schneider' },
    };
    expect(kioskDeviceSchema.safeParse(device).success).toBe(true);
    expect(kioskDeviceSchema.safeParse({ ...device, name: 'x'.repeat(61) }).success).toBe(false);
  });

  test('locked details', () => {
    expect(kioskLockedDetailsSchema.safeParse({ retryAfterSeconds: 0 }).success).toBe(false);
    expect(kioskLockedDetailsSchema.safeParse({ retryAfterSeconds: 900 }).success).toBe(true);
  });

  test('every kiosk endpoint except pair is device-authenticated, nothing else is', () => {
    for (const [name, endpoint] of Object.entries(endpoints.kiosk)) {
      expect(endpoint.auth, name).toBe(name === 'pair' ? 'public' : 'device');
      expect(endpoint.path.startsWith('/v1/kiosk/')).toBe(true);
    }
    const deviceEndpoints = allEndpoints(endpoints).filter((e) => e.auth === 'device');
    expect(deviceEndpoints).toHaveLength(5);
    expect(deviceEndpoints.every((e) => e.path.startsWith('/v1/kiosk/'))).toBe(true);
  });

  test('new error codes parse', () => {
    for (const code of [
      'KIOSK_PAIRING_INVALID',
      'KIOSK_DEVICE_REVOKED',
      'KIOSK_CREDENTIALS_INVALID',
      'KIOSK_LOCKED',
      'KIOSK_NOT_STORE_MEMBER',
      'MONTH_LOCKED',
      'TIME_ENTRY_OVERLAP',
      'UNPLANNED_NOT_PENDING',
    ]) {
      expect(apiErrorSchema.parse({ code, message: 'x' }).code).toBe(code);
    }
  });
});
