/** Permission sections of a store, in display order. */
export const sections = [
  'dashboard',
  'shifts',
  'availability',
  'absences',
  'workers',
  'time_tracking',
  'payroll',
  'store_settings',
  'activities',
] as const;
export type Section = (typeof sections)[number];

/** Sections that may never be given above `none` to a worker. */
export const managerOnlySections: readonly Section[] = ['time_tracking', 'payroll'];

/** Days an owner may keep working without two-factor authentication after becoming owner. */
export const ownerTwoFactorGraceDays = 7;

export const permissionLevels = ['none', 'view', 'edit'] as const;
export type PermissionLevel = (typeof permissionLevels)[number];

/** Returns the numeric rank of a level (`none` < `view` < `edit`). */
export function levelRank(level: PermissionLevel): 0 | 1 | 2 {
  switch (level) {
    case 'none':
      return 0;
    case 'view':
      return 1;
    case 'edit':
      return 2;
  }
}

/** Roles a member can hold in a store; ownership is a business-level flag instead. */
export const storeRoles = ['manager', 'worker'] as const;
export type StoreRole = (typeof storeRoles)[number];

export interface Grant {
  level: PermissionLevel;
  canGrant: boolean;
}

// Frozen because effectiveGrant hands out these shared objects; a caller mutating one would
// otherwise change the answer for every later call.
export const noGrant: Readonly<Grant> = Object.freeze({ level: 'none', canGrant: false });
const ownerGrant: Readonly<Grant> = Object.freeze({ level: 'edit', canGrant: true });

export interface StoreActor {
  isOwner: boolean;
  role: StoreRole | null;
  grants: Partial<Record<Section, Grant>>;
}

/** Reasons `checkGrant` refuses a grant; the API returns them in `GRANT_NOT_ALLOWED` details. */
export const grantRejections = [
  'NO_GRANT_RIGHT',
  'EXCEEDS_OWN_LEVEL',
  'MANAGER_ONLY_SECTION',
  'CANNOT_DELEGATE_WITHOUT_ACCESS',
  'SELF_GRANT',
] as const;
export type GrantRejection = (typeof grantRejections)[number];

/** Reasons `findStaleGrants` reports; a subset of `grantRejections`. */
export const staleGrantReasons = [
  'NO_GRANT_RIGHT',
  'EXCEEDS_OWN_LEVEL',
] as const satisfies readonly GrantRejection[];
export type StaleGrantReason = (typeof staleGrantReasons)[number];

/** Returns the grant an actor effectively holds; owners hold `edit` with grant right everywhere. */
export function effectiveGrant(actor: StoreActor, section: Section): Readonly<Grant> {
  if (actor.isOwner) return ownerGrant;
  return actor.grants[section] ?? noGrant;
}

/** Tells whether the actor holds at least the given level on a section. */
export function hasAccess(
  actor: StoreActor,
  section: Section,
  min: Exclude<PermissionLevel, 'none'>,
): boolean {
  return levelRank(effectiveGrant(actor, section).level) >= levelRank(min);
}

/**
 * Decides whether the granter may change another member's grant from `current` (default: none)
 * to `requested`. Both values must be within what the granter could give, so a lower-level
 * granter can neither raise a grant above their own nor undo a higher one.
 */
export function checkGrant(input: {
  granter: StoreActor;
  granterMemberId: string;
  targetMemberId: string;
  targetRole: StoreRole;
  section: Section;
  requested: Grant;
  current?: Grant;
}): { ok: true } | { ok: false; reason: GrantRejection } {
  const { granter, section, requested } = input;
  if (input.granterMemberId === input.targetMemberId) return { ok: false, reason: 'SELF_GRANT' };
  if (requested.canGrant && requested.level === 'none') {
    return { ok: false, reason: 'CANNOT_DELEGATE_WITHOUT_ACCESS' };
  }
  if (
    input.targetRole === 'worker' &&
    managerOnlySections.includes(section) &&
    requested.level !== 'none'
  ) {
    return { ok: false, reason: 'MANAGER_ONLY_SECTION' };
  }
  const own = effectiveGrant(granter, section);
  if (!own.canGrant) return { ok: false, reason: 'NO_GRANT_RIGHT' };
  if (levelRank(requested.level) > levelRank(own.level)) {
    return { ok: false, reason: 'EXCEEDS_OWN_LEVEL' };
  }
  const current = input.current ?? noGrant;
  if (levelRank(current.level) > levelRank(own.level)) {
    return { ok: false, reason: 'EXCEEDS_OWN_LEVEL' };
  }
  return { ok: true };
}

/** Lists grants the granter has given that they could no longer give with their current rights. */
export function findStaleGrants(
  granter: StoreActor,
  given: { targetMemberId: string; section: Section; grant: Grant }[],
): {
  targetMemberId: string;
  section: Section;
  grant: Grant;
  reason: StaleGrantReason;
}[] {
  const stale: ReturnType<typeof findStaleGrants> = [];
  for (const entry of given) {
    if (entry.grant.level === 'none') continue;
    const own = effectiveGrant(granter, entry.section);
    if (!own.canGrant) stale.push({ ...entry, reason: 'NO_GRANT_RIGHT' });
    else if (levelRank(entry.grant.level) > levelRank(own.level)) {
      stale.push({ ...entry, reason: 'EXCEEDS_OWN_LEVEL' });
    }
  }
  return stale;
}
