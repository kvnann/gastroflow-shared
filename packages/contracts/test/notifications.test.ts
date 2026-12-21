import { describe, expect, test } from 'vitest';
import {
  endpoints,
  markNotificationsReadRequestSchema,
  notificationCreatedEventSchema,
  notificationListQuerySchema,
  notificationPageSchema,
  notificationPreferencesSchema,
  notificationSchema,
  notificationTypes,
  realtimeEvents,
  realtimePath,
  registerPushTokenRequestSchema,
  pushDataSchema,
  shiftNotClaimableDetailsSchema,
  shiftsChangedEventSchema,
} from '../src/index.js';

const id = '0190b3a0-7c1e-7d2a-8f4b-1a2b3c4d5e6f';
const base = { id, createdAt: '2026-12-14T08:00:00Z', readAt: null };
const assigned = {
  ...base,
  type: 'shift.assigned',
  payload: {
    storeId: id,
    storeName: 'Cafe Nord',
    shiftId: id,
    date: '2026-12-15',
    startTime: '09:00',
    endTime: '17:00',
    previous: null,
  },
};

describe('notifications', () => {
  test('seventeen types', () => {
    expect(notificationTypes).toEqual([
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
    ]);
  });
  test('unknown notification types are dropped from a page', () => {
    expect(
      notificationPageSchema.parse({
        items: [assigned, { ...assigned, type: 'payroll.ready' }],
        nextCursor: null,
      }).items,
    ).toHaveLength(1);
  });
  test('payload must match its type', () => {
    expect(
      notificationSchema.safeParse({ ...assigned, type: 'shift_plan.published' }).success,
    ).toBe(false);
  });
  test('every type parses its payload', () => {
    const claim = {
      storeId: id,
      storeName: 'x',
      claimId: id,
      shiftId: id,
      date: '2026-12-15',
      startTime: '09:00',
      endTime: '17:00',
    };
    const samples = [
      {
        type: 'shift_plan.published',
        payload: { storeId: id, storeName: 'x', weekStarts: ['2026-12-14'], shiftCount: 3 },
      },
      {
        type: 'shift.changed',
        payload: {
          ...assigned.payload,
          previous: { date: '2026-12-14', startTime: '08:00', endTime: '16:00' },
        },
      },
      { type: 'shift.unassigned', payload: assigned.payload },
      { type: 'shift.cancelled', payload: assigned.payload },
      { type: 'shift_claim.created', payload: { ...claim, claimantName: 'Mia Schneider' } },
      { type: 'shift_claim.approved', payload: claim },
      {
        type: 'shift_claim.rejected',
        payload: { ...claim, reasonCode: 'manager', reason: 'full' },
      },
      { type: 'shift_claim.rejected', payload: { ...claim, reasonCode: 'taken', reason: null } },
    ];
    for (const sample of samples)
      expect(notificationSchema.safeParse({ ...base, ...sample }).success, sample.type).toBe(true);
  });
  test('mark read needs ids or all', () => {
    expect(markNotificationsReadRequestSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(markNotificationsReadRequestSchema.safeParse({ ids: [id] }).success).toBe(true);
    expect(markNotificationsReadRequestSchema.safeParse({ all: true }).success).toBe(true);
    expect(markNotificationsReadRequestSchema.safeParse({ all: false }).success).toBe(false);
  });
  test('unreadOnly accepts query strings', () => {
    expect(notificationListQuerySchema.parse({ unreadOnly: 'true' }).unreadOnly).toBe(true);
    expect(notificationListQuerySchema.parse({ unreadOnly: 'false' }).unreadOnly).toBe(false);
    expect(notificationListQuerySchema.safeParse({ unreadOnly: 'maybe' }).success).toBe(false);
    expect(notificationListQuerySchema.parse({}).limit).toBe(50);
  });
});

describe('preferences and push tokens', () => {
  test('preferences', () => {
    expect(notificationPreferencesSchema.safeParse({ push: true, email: 'fallback' }).success).toBe(
      true,
    );
    expect(
      notificationPreferencesSchema.safeParse({ push: true, email: 'sometimes' }).success,
    ).toBe(false);
  });
  test('expo push tokens only', () => {
    expect(
      registerPushTokenRequestSchema.safeParse({
        token: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
        platform: 'ios',
      }).success,
    ).toBe(true);
    expect(
      registerPushTokenRequestSchema.safeParse({ token: 'ExpoPushToken[abc]', platform: 'android' })
        .success,
    ).toBe(true);
    expect(
      registerPushTokenRequestSchema.safeParse({ token: 'abc', platform: 'ios' }).success,
    ).toBe(false);
    expect(
      registerPushTokenRequestSchema.safeParse({ token: 'ExpoPushToken[a b]', platform: 'ios' })
        .success,
    ).toBe(false);
  });
});

describe('realtime', () => {
  test('constants', () => {
    expect(realtimePath).toBe('/v1/socket');
    expect(realtimeEvents.notificationCreated).toBe('notification.created');
    expect(realtimeEvents.shiftsChanged).toBe('shifts.changed');
    expect(realtimeEvents.subscribeStore).toBe('store.subscribe');
    expect(realtimeEvents.unsubscribeStore).toBe('store.unsubscribe');
  });
  test('event payloads', () => {
    expect(
      notificationCreatedEventSchema.safeParse({ businessId: id, notification: assigned }).success,
    ).toBe(true);
    expect(
      shiftsChangedEventSchema.safeParse({ businessId: id, storeId: id, dates: [] }).success,
    ).toBe(false);
    expect(
      shiftsChangedEventSchema.safeParse({ businessId: id, storeId: id, dates: ['2026-12-14'] })
        .success,
    ).toBe(true);
    expect(
      shiftsChangedEventSchema.safeParse({
        businessId: id,
        storeId: id,
        dates: Array.from({ length: 400 }, () => '2026-12-14'),
      }).success,
    ).toBe(true);
    expect(
      shiftsChangedEventSchema.safeParse({
        businessId: id,
        storeId: id,
        dates: Array.from({ length: 401 }, () => '2026-12-14'),
      }).success,
    ).toBe(false);
  });
  test('claim rejection needs a code', () => {
    const payload = { ...assigned.payload, claimId: id, reason: null };
    expect(
      notificationSchema.safeParse({ ...base, type: 'shift_claim.rejected', payload }).success,
    ).toBe(false);
  });
  test('push data', () => {
    const data = {
      businessId: id,
      storeId: null,
      type: 'future.type',
      shiftId: null,
      notificationId: id,
    };
    expect(pushDataSchema.safeParse(data).success).toBe(true);
    expect(pushDataSchema.safeParse({ ...data, notificationId: undefined }).success).toBe(false);
    expect(shiftNotClaimableDetailsSchema.safeParse([]).success).toBe(true);
  });
  test('endpoints', () => {
    expect(endpoints.notifications.getPreferences.path).toBe('/v1/me/notification-preferences');
    expect(endpoints.notifications.markRead.path).toBe(
      '/v1/businesses/:businessId/me/notifications/read',
    );
    expect(endpoints.pushTokens.unregister.method).toBe('POST');
    expect(endpoints.pushTokens.register.method).toBe('PUT');
  });

  describe('phase 3 types', () => {
    const slot3 = { storeId: id, storeName: 'Cafe Nord' };
    const finished = {
      ...slot3,
      runId: id,
      status: 'succeeded',
      from: '2027-01-04',
      to: '2027-01-10',
      coveragePermille: 950,
      openShiftCount: 2,
    };
    test('schedule_run.finished parses; a wrong payload fails', () => {
      const n = { ...base, type: 'schedule_run.finished', payload: finished };
      expect(notificationSchema.safeParse(n).success).toBe(true);
      expect(
        notificationSchema.safeParse({ ...n, payload: { ...finished, status: 'queued' } }).success,
      ).toBe(false);
      expect(notificationSchema.safeParse({ ...n, payload: assigned.payload }).success).toBe(false);
      expect(
        notificationSchema.safeParse({
          ...n,
          payload: { ...finished, coveragePermille: null, openShiftCount: null, status: 'failed' },
        }).success,
      ).toBe(true);
    });
    test('absence and availability payloads', () => {
      const decided = {
        ...slot3,
        absenceId: id,
        type: 'vacation',
        from: '2027-01-04',
        to: '2027-01-08',
        reason: null,
      };
      for (const type of [
        'absence.approved',
        'absence.rejected',
        'absence.recorded',
        'absence.cancelled',
      ]) {
        expect(notificationSchema.safeParse({ ...base, type, payload: decided }).success).toBe(
          true,
        );
      }
      const requestedBase = { ...decided, reason: undefined };
      expect(
        notificationSchema.safeParse({
          ...base,
          type: 'absence.requested',
          payload: { ...requestedBase, memberName: 'Mia Schneider' },
        }).success,
      ).toBe(true);
      const opened = {
        ...slot3,
        requestId: id,
        from: '2027-01-04',
        to: '2027-01-31',
        deadline: '2026-12-20T18:00:00Z',
      };
      for (const type of ['availability_request.opened', 'availability_request.reminder']) {
        expect(notificationSchema.safeParse({ ...base, type, payload: opened }).success).toBe(true);
      }
    });
    test('a page keeps the new types and still drops unknown ones', () => {
      const page = notificationPageSchema.parse({
        items: [
          assigned,
          { ...base, type: 'schedule_run.finished', payload: finished },
          { ...base, type: 'future.type', payload: {} },
        ],
        nextCursor: null,
      });
      expect(page.items).toHaveLength(2);
    });
    test('push data takes an optional plan date', () => {
      const data = {
        businessId: id,
        storeId: null,
        type: 'schedule_run.finished',
        shiftId: null,
        notificationId: id,
      };
      expect(pushDataSchema.safeParse(data).success).toBe(true);
      expect(pushDataSchema.parse({ ...data, date: '2027-01-04' }).date).toBe('2027-01-04');
      expect(pushDataSchema.safeParse({ ...data, date: null }).success).toBe(true);
    });
  });
});
