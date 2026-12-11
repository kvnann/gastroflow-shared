import { sections } from '@kvnann/gastroflow-domain';
import { describe, expect, expectTypeOf, test } from 'vitest';
import type { z } from 'zod';
import {
  createInvitationRequestSchema,
  endpoints,
  memberListQuerySchema,
  memberPermissionsSchema,
  putPermissionsRequestSchema,
  membershipSchema,
  setPinRequestSchema,
  updateMemberRequestSchema,
  type AddOwnerRequest,
  type AssignStoreRequest,
  type CreateInvitationRequest,
  type LeaveMemberRequest,
  type SetPinRequest,
  type UpdateMemberRequest,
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
  test('member permissions carry at most one grant per section', () => {
    const base = { memberId: id(2), storeId: id(1), role: 'worker' };
    expect(memberPermissionsSchema.safeParse({ ...base, grants: sections.map(g) }).success).toBe(
      true,
    );
    // A server that predates a section omits it; the client treats a missing grant as none.
    expect(
      memberPermissionsSchema.safeParse({ ...base, grants: sections.slice(1).map(g) }).success,
    ).toBe(true);
  });
  test('member update must change something', () => {
    expect(updateMemberRequestSchema.safeParse({}).success).toBe(false);
    expect(updateMemberRequestSchema.safeParse({ birthDate: undefined }).success).toBe(false);
    expect(updateMemberRequestSchema.safeParse({ birthDate: null }).success).toBe(true);
    expect(updateMemberRequestSchema.safeParse({ birthDate: '2001-04-12' }).success).toBe(true);
  });
  test('membership tells whether the member has set a pin', () => {
    const membership = {
      business: { id: id(9), displayName: 'Cafe Mitte', status: 'active' },
      memberId: id(2),
      isOwner: false,
      clockCode: 102,
      hasPin: false,
      stores: [{ id: id(1), name: 'Mitte', role: 'worker', status: 'active' }],
    };
    expect(membershipSchema.parse(membership).hasPin).toBe(false);
    const withoutPin: Partial<typeof membership> = { ...membership };
    delete withoutPin.hasPin;
    expect(membershipSchema.safeParse(withoutPin).success).toBe(false);
  });
  test('request body types are exported as inputs', () => {
    expectTypeOf<UpdateMemberRequest>().toEqualTypeOf<{ birthDate?: string | null | undefined }>();
    expectTypeOf<LeaveMemberRequest>().toEqualTypeOf<{ leftOn: string }>();
    expectTypeOf<AssignStoreRequest>().toEqualTypeOf<{ role: 'manager' | 'worker' }>();
    expectTypeOf<AddOwnerRequest>().toEqualTypeOf<{ memberId: string }>();
    expectTypeOf<SetPinRequest>().toEqualTypeOf<{ pin: string }>();
    expectTypeOf<CreateInvitationRequest>().toEqualTypeOf<
      z.input<typeof createInvitationRequestSchema>
    >();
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
