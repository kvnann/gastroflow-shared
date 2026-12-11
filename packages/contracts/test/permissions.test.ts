import {
  grantRejections,
  sections,
  staleGrantReasons,
  storeRoles,
} from '@kvnann/gastroflow-domain';
import { describe, expect, expectTypeOf, test } from 'vitest';
import {
  endpoints,
  grantNotAllowedDetailsSchema,
  grantRejectionSchema,
  memberPermissionsSchema,
  myPermissionsSchema,
  putPermissionsRequestSchema,
  staleGrantReasonSchema,
  staleGrantSchema,
  storeRoleSchema,
  type MemberPermissions,
  type PutPermissionsRequest,
  type SectionGrant,
  type StaleGrant,
} from '../src/index.js';

const id = (n: number): string => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const g = (section: string, level = 'view') => ({ section, level, canGrant: false });

const stale = {
  targetMemberId: id(1),
  targetName: 'Mia Schneider',
  section: 'shifts',
  grant: { level: 'edit', canGrant: false },
  grantedBy: { memberId: id(2), name: 'Lena Fischer' },
  granterGrant: { level: 'view', canGrant: true },
  reason: 'EXCEEDS_OWN_LEVEL',
};

describe('grant rejections', () => {
  test('rejection, stale reason and role schemas are built from the domain lists', () => {
    expect(grantRejectionSchema.options).toEqual([...grantRejections]);
    expect(staleGrantReasonSchema.options).toEqual([...staleGrantReasons]);
    expect(storeRoleSchema.options).toEqual([...storeRoles]);
  });

  test('GRANT_NOT_ALLOWED details list a section and a reason per refused grant', () => {
    const details = [{ section: 'shifts', reason: 'EXCEEDS_OWN_LEVEL' }];
    expect(grantNotAllowedDetailsSchema.parse(details)).toEqual(details);
    expect(grantNotAllowedDetailsSchema.safeParse([{ section: 'shifts' }]).success).toBe(false);
    expect(
      grantNotAllowedDetailsSchema.parse([...details, { section: 'menu', reason: 'SELF_GRANT' }]),
    ).toEqual(details);
    expect(
      grantNotAllowedDetailsSchema.parse([...details, { section: 'shifts', reason: 'LOCKED' }]),
    ).toEqual(details);
  });
});

describe('stale grants', () => {
  test("carry the granter's current grant so a revoke can lower to it", () => {
    expect(staleGrantSchema.parse(stale).granterGrant).toEqual({ level: 'view', canGrant: true });
    const withoutGranter: Partial<typeof stale> = { ...stale };
    delete withoutGranter.granterGrant;
    expect(staleGrantSchema.safeParse(withoutGranter).success).toBe(false);
    expectTypeOf<StaleGrant['reason']>().toEqualTypeOf<'NO_GRANT_RIGHT' | 'EXCEEDS_OWN_LEVEL'>();
  });
});

describe('forward-compatible permission responses', () => {
  const base = { memberId: id(2), storeId: id(1), role: 'worker' };

  test('member permissions drop grants for sections this client does not know', () => {
    const parsed = memberPermissionsSchema.parse({
      ...base,
      grants: [...sections.map((s) => g(s)), g('menu')],
    });
    expect(parsed.grants.map((x) => x.section)).toEqual([...sections]);
    expectTypeOf<MemberPermissions['grants']>().toEqualTypeOf<SectionGrant[]>();
  });

  test('member permissions still reject duplicates and malformed grants', () => {
    expect(
      memberPermissionsSchema.safeParse({ ...base, grants: [g('shifts'), g('shifts')] }).success,
    ).toBe(false);
    expect(
      memberPermissionsSchema.safeParse({ ...base, grants: [g('shifts', 'admin')] }).success,
    ).toBe(false);
    expect(
      memberPermissionsSchema.safeParse({ ...base, grants: [{ section: 'shifts' }] }).success,
    ).toBe(false);
  });

  test('my permissions drop unknown sections', () => {
    const parsed = myPermissionsSchema.parse({
      isOwner: false,
      role: 'manager',
      grants: [g('shifts'), g('pos')],
    });
    expect(parsed.grants).toEqual([g('shifts')]);
  });

  test('stale grant lists drop entries with an unknown section or reason', () => {
    const review = endpoints.permissions.review.response;
    expect(
      review.parse([stale, { ...stale, section: 'menu' }, { ...stale, reason: 'REVOKED_ROLE' }]),
    ).toEqual([stale]);
    expect(review.safeParse([{ ...stale, targetName: 1 }]).success).toBe(false);
  });

  test('requests stay strict about sections', () => {
    expect(putPermissionsRequestSchema.safeParse({ grants: [g('menu')] }).success).toBe(false);
    expectTypeOf<PutPermissionsRequest['grants'][number]['section']>().toEqualTypeOf<
      SectionGrant['section']
    >();
  });
});
