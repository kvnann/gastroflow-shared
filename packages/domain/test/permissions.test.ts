import { expect, test } from 'vitest';
import {
  checkGrant,
  effectiveGrant,
  findStaleGrants,
  grantRejections,
  noGrant,
  ownerTwoFactorGraceDays,
  staleGrantReasons,
  storeRoles,
  type GrantRejection,
  type StaleGrantReason,
  type StoreActor,
} from '../src/index.js';

const manager = (grants: StoreActor['grants']): StoreActor => ({
  isOwner: false,
  role: 'manager',
  grants,
});
const owner: StoreActor = { isOwner: true, role: null, grants: {} };
const base = { granterMemberId: 'm1', targetMemberId: 'm2', targetRole: 'worker' as const };

test('owner can grant anything except manager-only sections to workers', () => {
  expect(
    checkGrant({
      ...base,
      granter: owner,
      section: 'shifts',
      requested: { level: 'edit', canGrant: true },
    }),
  ).toEqual({ ok: true });
  expect(
    checkGrant({
      ...base,
      granter: owner,
      section: 'payroll',
      requested: { level: 'view', canGrant: false },
    }),
  ).toEqual({ ok: false, reason: 'MANAGER_ONLY_SECTION' });
});

test('cannot exceed own level', () => {
  const g = manager({ shifts: { level: 'view', canGrant: true } });
  expect(
    checkGrant({
      ...base,
      granter: g,
      section: 'shifts',
      requested: { level: 'edit', canGrant: false },
    }),
  ).toEqual({ ok: false, reason: 'EXCEEDS_OWN_LEVEL' });
});

test('needs grant right', () => {
  const g = manager({ shifts: { level: 'edit', canGrant: false } });
  expect(
    checkGrant({
      ...base,
      granter: g,
      section: 'shifts',
      requested: { level: 'view', canGrant: false },
    }),
  ).toEqual({ ok: false, reason: 'NO_GRANT_RIGHT' });
});

test('revoking to none is allowed with grant right', () => {
  const g = manager({ shifts: { level: 'view', canGrant: true } });
  expect(
    checkGrant({
      ...base,
      granter: g,
      section: 'shifts',
      requested: { level: 'none', canGrant: false },
    }),
  ).toEqual({ ok: true });
});

test('canGrant needs at least view', () => {
  expect(
    checkGrant({
      ...base,
      granter: owner,
      section: 'shifts',
      requested: { level: 'none', canGrant: true },
    }),
  ).toEqual({ ok: false, reason: 'CANNOT_DELEGATE_WITHOUT_ACCESS' });
});

test('no self grants', () => {
  expect(
    checkGrant({
      ...base,
      targetMemberId: 'm1',
      granter: owner,
      section: 'shifts',
      requested: { level: 'view', canGrant: false },
    }),
  ).toEqual({ ok: false, reason: 'SELF_GRANT' });
});

test('stale grants after downgrade', () => {
  const g = manager({ shifts: { level: 'view', canGrant: true } });
  expect(
    findStaleGrants(g, [
      { targetMemberId: 'm2', section: 'shifts', grant: { level: 'edit', canGrant: false } },
    ])[0]?.reason,
  ).toBe('EXCEEDS_OWN_LEVEL');
});

test('stale grants after losing the grant right', () => {
  const g = manager({ shifts: { level: 'edit', canGrant: false } });
  expect(
    findStaleGrants(g, [
      { targetMemberId: 'm2', section: 'shifts', grant: { level: 'view', canGrant: false } },
    ])[0]?.reason,
  ).toBe('NO_GRANT_RIGHT');
  expect(findStaleGrants(owner, [])).toEqual([]);
});

test('rejection and role lists are exported at runtime', () => {
  expect(grantRejections).toEqual([
    'NO_GRANT_RIGHT',
    'EXCEEDS_OWN_LEVEL',
    'MANAGER_ONLY_SECTION',
    'CANNOT_DELEGATE_WITHOUT_ACCESS',
    'SELF_GRANT',
  ]);
  expect(staleGrantReasons).toEqual(['NO_GRANT_RIGHT', 'EXCEEDS_OWN_LEVEL']);
  const stale: GrantRejection = staleGrantReasons[0] satisfies StaleGrantReason;
  expect(grantRejections).toContain(stale);
  expect(storeRoles).toEqual(['manager', 'worker']);
});

test('shared default grants cannot be mutated through a result', () => {
  const worker: StoreActor = { isOwner: false, role: 'worker', grants: {} };
  expect(Object.isFrozen(noGrant)).toBe(true);
  expect(Object.isFrozen(effectiveGrant(worker, 'shifts'))).toBe(true);
  expect(Object.isFrozen(effectiveGrant(owner, 'shifts'))).toBe(true);
  expect(() => {
    (effectiveGrant(worker, 'shifts') as { level: string }).level = 'edit';
  }).toThrow(TypeError);
  expect(effectiveGrant(worker, 'shifts')).toEqual({ level: 'none', canGrant: false });
});

test('cannot lower or remove a grant above own level', () => {
  const g = manager({ shifts: { level: 'view', canGrant: true } });
  expect(
    checkGrant({
      ...base,
      granter: g,
      section: 'shifts',
      current: { level: 'edit', canGrant: false },
      requested: { level: 'none', canGrant: false },
    }),
  ).toEqual({ ok: false, reason: 'EXCEEDS_OWN_LEVEL' });
});

test('can lower a grant within own level', () => {
  const g = manager({ shifts: { level: 'view', canGrant: true } });
  expect(
    checkGrant({
      ...base,
      granter: g,
      section: 'shifts',
      current: { level: 'view', canGrant: false },
      requested: { level: 'none', canGrant: false },
    }),
  ).toEqual({ ok: true });
});

test('owner can lower any grant', () => {
  expect(
    checkGrant({
      ...base,
      granter: owner,
      section: 'shifts',
      current: { level: 'edit', canGrant: true },
      requested: { level: 'none', canGrant: false },
    }),
  ).toEqual({ ok: true });
});

test('owners get seven days to set up two-factor authentication', () => {
  expect(ownerTwoFactorGraceDays).toBe(7);
});
