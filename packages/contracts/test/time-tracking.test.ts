import { describe, expect, test } from 'vitest';
import {
  correctionTimesSchema,
  createTimeCorrectionRequestSchema,
  defaultTimeTrackingSettings,
  endpoints,
  liveBoardSchema,
  monthStatusSchema,
  notificationPageSchema,
  putTimeTrackingSettingsRequestSchema,
  realtimeEvents,
  timeEntryListQuerySchema,
  timeEntryListSchema,
  timeStatusEventSchema,
  unplannedDecisionRequestSchema,
  monthStatusQuerySchema,
} from '../src/index.js';
import { timeTrackingDefaults } from '@kvnann/gastroflow-domain';

const id = '0190b3a0-7c1e-7d2a-8f4b-1a2b3c4d5e6f';
const times = {
  startAt: '2026-12-14T08:00:00Z',
  endAt: '2026-12-14T16:00:00Z',
  breaks: [{ startAt: '2026-12-14T11:00:00Z', endAt: '2026-12-14T11:30:00Z' }],
};
const adjust = { kind: 'adjust', entryKey: id, version: 1, ...times, reason: 'vergessen' };
const entry = {
  key: id,
  memberId: id,
  member: { firstName: 'Mia', lastName: 'Schneider' },
  storeId: id,
  workDate: '2026-12-14',
  startAt: times.startAt,
  endAt: times.endAt,
  breaks: [],
  state: 'out',
  workedMinutes: 480,
  breakMinutes: 0,
  plannedMinutes: 480,
  plannedOverlapMinutes: 480,
  unplannedMinutes: 0,
  unplanned: { status: 'none', approvedMinutes: 0, rejectedMinutes: 0, pendingMinutes: 0 },
  shiftIds: [],
  flags: ['late_start'],
  corrected: false,
  locked: false,
  version: 1,
};

describe('corrections', () => {
  test('adjust needs a version', () => {
    expect(createTimeCorrectionRequestSchema.safeParse(adjust).success).toBe(true);
    expect(
      createTimeCorrectionRequestSchema.safeParse({ ...adjust, version: undefined }).success,
    ).toBe(false);
  });

  test('reason is trimmed and at least 3 characters', () => {
    expect(createTimeCorrectionRequestSchema.safeParse({ ...adjust, reason: 'ok' }).success).toBe(
      false,
    );
    const parsed = createTimeCorrectionRequestSchema.parse({ ...adjust, reason: '  vergessen  ' });
    expect(parsed.reason).toBe('vergessen');
    expect(createTimeCorrectionRequestSchema.safeParse({ ...adjust, reason: '   ' }).success).toBe(
      false,
    );
  });

  test.each([
    [
      'break before the session',
      { breaks: [{ startAt: '2026-12-14T07:00:00Z', endAt: '2026-12-14T07:30:00Z' }] },
    ],
    [
      'break after the session',
      { breaks: [{ startAt: '2026-12-14T15:50:00Z', endAt: '2026-12-14T16:10:00Z' }] },
    ],
    [
      'overlapping breaks',
      {
        breaks: [
          { startAt: '2026-12-14T11:00:00Z', endAt: '2026-12-14T11:30:00Z' },
          { startAt: '2026-12-14T11:20:00Z', endAt: '2026-12-14T11:40:00Z' },
        ],
      },
    ],
    [
      'empty break',
      { breaks: [{ startAt: '2026-12-14T11:00:00Z', endAt: '2026-12-14T11:00:00Z' }] },
    ],
    ['end before start', { endAt: '2026-12-14T07:00:00Z', breaks: [] }],
    ['25 hours', { endAt: '2026-12-15T09:00:00Z', breaks: [] }],
    [
      'more than ten breaks',
      {
        breaks: Array.from({ length: 11 }, (_, i) => ({
          startAt: `2026-12-14T1${String(i % 10)}:00:00Z`,
          endAt: `2026-12-14T1${String(i % 10)}:05:00Z`,
        })),
      },
    ],
  ])('rejects %s', (_name, patch) => {
    expect(createTimeCorrectionRequestSchema.safeParse({ ...adjust, ...patch }).success).toBe(
      false,
    );
    expect(correctionTimesSchema.safeParse({ ...times, ...patch }).success).toBe(false);
  });

  test('24 hours exactly and touching breaks pass', () => {
    const touching = {
      ...times,
      endAt: '2026-12-15T08:00:00Z',
      breaks: [
        { startAt: '2026-12-14T08:00:00Z', endAt: '2026-12-14T09:00:00Z' },
        { startAt: '2026-12-14T09:00:00Z', endAt: '2026-12-14T10:00:00Z' },
      ],
    };
    expect(correctionTimesSchema.safeParse(touching).success).toBe(true);
  });

  test('breaks may be given in any order', () => {
    const reversed = {
      ...times,
      breaks: [
        { startAt: '2026-12-14T12:00:00Z', endAt: '2026-12-14T12:15:00Z' },
        { startAt: '2026-12-14T11:00:00Z', endAt: '2026-12-14T11:15:00Z' },
      ],
    };
    expect(correctionTimesSchema.safeParse(reversed).success).toBe(true);
  });

  test('add checks times too and void needs none', () => {
    const add = { kind: 'add', memberId: id, ...times, reason: 'vergessen' };
    expect(createTimeCorrectionRequestSchema.safeParse(add).success).toBe(true);
    expect(
      createTimeCorrectionRequestSchema.safeParse({ ...add, endAt: add.startAt }).success,
    ).toBe(false);
    expect(
      createTimeCorrectionRequestSchema.safeParse({
        kind: 'void',
        entryKey: id,
        version: 2,
        reason: 'doppelt',
      }).success,
    ).toBe(true);
    expect(
      createTimeCorrectionRequestSchema.safeParse({ kind: 'void', entryKey: id, reason: 'doppelt' })
        .success,
    ).toBe(false);
  });
});

describe('unplanned decision', () => {
  test('a rejection needs a reason, an approval does not', () => {
    expect(
      unplannedDecisionRequestSchema.safeParse({ decision: 'reject', version: 1, reason: null })
        .success,
    ).toBe(false);
    expect(
      unplannedDecisionRequestSchema.safeParse({ decision: 'reject', version: 1, reason: 'privat' })
        .success,
    ).toBe(true);
    expect(
      unplannedDecisionRequestSchema.safeParse({ decision: 'approve', version: 1, reason: null })
        .success,
    ).toBe(true);
    expect(
      unplannedDecisionRequestSchema.safeParse({ decision: 'approve', version: 0, reason: null })
        .success,
    ).toBe(false);
  });
});

describe('settings', () => {
  const ok = { missingClockOutGraceMinutes: 120, punctualityToleranceMinutes: 5, version: 0 };
  test.each([
    [{ missingClockOutGraceMinutes: 125 }, false],
    [{ missingClockOutGraceMinutes: 720 }, true],
    [{ missingClockOutGraceMinutes: 30 }, true],
    [{ missingClockOutGraceMinutes: 15 }, false],
    [{ missingClockOutGraceMinutes: 735 }, false],
    [{ punctualityToleranceMinutes: 31 }, false],
    [{ punctualityToleranceMinutes: 0 }, true],
    [{ punctualityToleranceMinutes: 30 }, true],
  ])('%j', (patch, valid) => {
    expect(putTimeTrackingSettingsRequestSchema.safeParse({ ...ok, ...patch }).success).toBe(valid);
  });

  test('defaults equal the domain defaults and validate', () => {
    expect(defaultTimeTrackingSettings).toEqual({
      missingClockOutGraceMinutes: timeTrackingDefaults.missingClockOutGraceMinutes,
      punctualityToleranceMinutes: timeTrackingDefaults.punctualityToleranceMinutes,
      version: 0,
    });
    expect(
      putTimeTrackingSettingsRequestSchema.safeParse(defaultTimeTrackingSettings).success,
    ).toBe(true);
  });
});

describe('lists and boards', () => {
  const list = { entries: [entry], noShows: [], rejected: [], ignoredEventCount: 0 };

  test('an unknown flag drops only that flag', () => {
    const parsed = timeEntryListSchema.parse({
      ...list,
      entries: [{ ...entry, flags: ['late_start', 'teleported', 'after_lock'] }],
    });
    expect(parsed.entries[0]?.flags).toEqual(['late_start', 'after_lock']);
  });

  test('a malformed flag still fails', () => {
    expect(
      timeEntryListSchema.safeParse({ ...list, entries: [{ ...entry, flags: [3] }] }).success,
    ).toBe(false);
  });

  test('a live status of a newer server reads as out', () => {
    const member = {
      memberId: id,
      firstName: 'Mia',
      lastName: 'Schneider',
      state: 'working',
      since: null,
      shifts: [],
    };
    const parsed = liveBoardSchema.parse({
      date: '2026-12-14',
      members: [
        { ...member, status: 'future' },
        { ...member, status: 'not_arrived' },
      ],
    });
    expect(parsed.members.map((m) => m.status)).toEqual(['out', 'not_arrived']);
  });

  test('flagged query reads text and booleans', () => {
    const range = { from: '2026-12-01', to: '2026-12-31' };
    expect(timeEntryListQuerySchema.parse({ ...range, flagged: 'false' }).flagged).toBe(false);
    expect(timeEntryListQuerySchema.parse({ ...range, flagged: 'true' }).flagged).toBe(true);
    expect(timeEntryListQuerySchema.parse({ ...range, flagged: true }).flagged).toBe(true);
    expect(
      timeEntryListQuerySchema.safeParse({ from: '2026-12-01', to: '2027-01-05' }).success,
    ).toBe(false);
  });
});

describe('months', () => {
  const status = {
    month: '2026-12',
    status: 'open',
    lockDueAt: '2026-12-31T23:00:00Z',
    lockedAt: null,
    postLockCorrectionCount: 0,
  };
  test.each([
    ['2026-13', false],
    ['2026-00', false],
    ['2026-1', false],
    ['2026-12', true],
  ])('month %s', (month, ok) => {
    expect(monthStatusSchema.safeParse({ ...status, month }).success).toBe(ok);
  });
  test('year query', () => {
    expect(monthStatusQuerySchema.parse({ year: '2026' }).year).toBe(2026);
    expect(monthStatusQuerySchema.safeParse({ year: '2019' }).success).toBe(false);
  });
});

describe('realtime, notification and endpoints', () => {
  test('time status event', () => {
    expect(realtimeEvents.timeStatus).toBe('time.status');
    const member = { memberId: id, state: 'working', since: null };
    const base = { businessId: id, storeId: id, date: '2026-12-14' };
    expect(timeStatusEventSchema.safeParse({ ...base, members: [member] }).success).toBe(true);
    expect(timeStatusEventSchema.safeParse({ ...base, members: [] }).success).toBe(false);
    expect(
      timeStatusEventSchema.safeParse({
        ...base,
        members: Array.from({ length: 201 }, () => member),
      }).success,
    ).toBe(false);
  });

  test('a correction notification parses and an old client drops unknown types', () => {
    const base = { id, createdAt: '2026-12-14T08:00:00Z', readAt: null };
    const correction = {
      ...base,
      type: 'time_correction.created',
      payload: {
        storeId: id,
        storeName: 'Cafe Nord',
        correctionId: id,
        memberName: 'Mia Schneider',
        workDate: '2026-12-14',
        postLock: true,
        reason: 'vergessen',
      },
    };
    expect(
      notificationPageSchema.parse({ items: [correction], nextCursor: null }).items,
    ).toHaveLength(1);
    expect(
      notificationPageSchema.safeParse({
        items: [{ ...correction, payload: { ...correction.payload, postLock: 'yes' } }],
        nextCursor: null,
      }).success,
    ).toBe(false);
  });

  test('paths', () => {
    const s = '/v1/businesses/:businessId/stores/:storeId';
    expect(endpoints.kioskDevices.createPairingCode.path).toBe(`${s}/kiosk-devices/pairing-codes`);
    expect(endpoints.timeEntries.decideUnplanned.path).toBe(
      `${s}/time-entries/:entryKey/unplanned-decision`,
    );
    expect(endpoints.timeCorrections.create.method).toBe('POST');
    expect(endpoints.monthCloses.list.path).toBe(`${s}/month-closes`);
    expect(endpoints.timeTrackingSettings.put.method).toBe('PUT');
    expect(endpoints.me.timeEntries.path).toBe('/v1/businesses/:businessId/me/time-entries');
    expect(endpoints.timeTracking.live.path).toBe(`${s}/time-tracking/live`);
  });
});
