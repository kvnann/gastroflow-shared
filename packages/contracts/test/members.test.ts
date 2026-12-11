import { sections } from '@kvnann/gastroflow-domain';
import { describe, expect, test } from 'vitest';
import {
  createInvitationRequestSchema,
  endpoints,
  memberListQuerySchema,
  memberPermissionsSchema,
  putPermissionsRequestSchema,
  setPinRequestSchema,
} from '../src/index.js';

const id = (n: number): string => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const s1 = { storeId: id(1), role: 'worker' as const };
const inv = {
  email: 'mia.schneider@example.com',
  firstName: 'Mia',
  lastName: 'Schneider',
  stores: [s1],
};
const g = (section: string) => ({ section, level: 'view', canGrant: false });

describe('member contracts', () => {
  test('invitation needs at least one store and unique stores', () => {
    expect(createInvitationRequestSchema.safeParse(inv).success).toBe(true);
    expect(createInvitationRequestSchema.safeParse({ ...inv, stores: [] }).success).toBe(false);
    expect(
      createInvitationRequestSchema.safeParse({ ...inv, stores: [s1, { ...s1, role: 'manager' }] })
        .success,
    ).toBe(false);
  });
  test('permissions put rejects duplicate sections and empty sets', () => {
    expect(
      putPermissionsRequestSchema.safeParse({ grants: [g('shifts'), g('shifts')] }).success,
    ).toBe(false);
    expect(putPermissionsRequestSchema.safeParse({ grants: [] }).success).toBe(false);
    expect(putPermissionsRequestSchema.safeParse({ grants: [g('shifts')] }).success).toBe(true);
  });
  test('member permissions carry exactly one grant per section', () => {
    const base = { memberId: id(2), storeId: id(1), role: 'worker' };
    expect(memberPermissionsSchema.safeParse({ ...base, grants: sections.map(g) }).success).toBe(
      true,
    );
    expect(
      memberPermissionsSchema.safeParse({ ...base, grants: sections.slice(1).map(g) }).success,
    ).toBe(false);
  });
  test('leftOn must be a date, not a timestamp', () => {
    expect(endpoints.members.leave.body.safeParse({ leftOn: '2026-03-01T00:00:00Z' }).success).toBe(
      false,
    );
    expect(endpoints.members.leave.body.safeParse({ leftOn: '2026-03-01' }).success).toBe(true);
  });
  test('pin must be exactly four digits', () => {
    expect(setPinRequestSchema.safeParse({ pin: '1357' }).success).toBe(true);
    expect(setPinRequestSchema.safeParse({ pin: '135' }).success).toBe(false);
    expect(setPinRequestSchema.safeParse({ pin: '13a7' }).success).toBe(false);
  });
  test('member list limit accepts numeric strings, defaults to 50 and is capped at 100', () => {
    expect(memberListQuerySchema.parse({ limit: '20' }).limit).toBe(20);
    expect(memberListQuerySchema.parse({ limit: 20 }).limit).toBe(20);
    expect(memberListQuerySchema.parse({}).limit).toBe(50);
    for (const bad of ['0', '101', 'abc', '1.5', 101, 0])
      expect(memberListQuerySchema.safeParse({ limit: bad }).success).toBe(false);
  });
  test('invitation preview is public', () => {
    expect(endpoints.invitations.preview.auth).toBe('public');
  });
});
