import {
  grantRejections,
  permissionLevels,
  sections,
  staleGrantReasons,
} from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { droppingUnknown } from './forward-compatible.js';
import { storeRoleSchema } from './members.js';
import { uuidSchema } from './primitives.js';

export const sectionSchema = z.enum(sections);
export const permissionLevelSchema = z.enum(permissionLevels);

/** Why a grant was refused; `GRANT_NOT_ALLOWED` details carry one per refused section. */
export const grantRejectionSchema = z.enum(grantRejections);

/** Why a given grant is listed for review. */
export const staleGrantReasonSchema = z.enum(staleGrantReasons);

/** Permission level on one section plus the right to hand that section on to others. */
export const grantSchema = z.object({
  section: sectionSchema,
  level: permissionLevelSchema,
  canGrant: z.boolean(),
});
export type SectionGrant = z.output<typeof grantSchema>;

/** A level and grant right without the section, e.g. what a member holds on a known section. */
export const levelGrantSchema = z.object({ level: permissionLevelSchema, canGrant: z.boolean() });
export type LevelGrant = z.output<typeof levelGrantSchema>;

const uniqueSections = (grants: { section: string }[]): boolean =>
  new Set(grants.map((g) => g.section)).size === grants.length;

/**
 * Grants as returned by the API. Grants for sections this client does not know yet are dropped;
 * a known section without a grant means `none`, so the list may be shorter than `sections`.
 */
const responseGrantsSchema = droppingUnknown(
  z.array(grantSchema).refine(uniqueSections, 'Sections must be unique'),
  { section: sections },
);

/** All grants of one member in one store; at most one entry per section. */
export const memberPermissionsSchema = z.object({
  memberId: uuidSchema,
  storeId: uuidSchema,
  role: storeRoleSchema,
  grants: responseGrantsSchema,
});
export type MemberPermissions = z.output<typeof memberPermissionsSchema>;

/** Partial set of grants to change; sections not listed stay untouched. */
export const putPermissionsRequestSchema = z.object({
  grants: z.array(grantSchema).min(1).refine(uniqueSections, 'Sections must be unique'),
});
export type PutPermissionsRequest = z.input<typeof putPermissionsRequestSchema>;

/** The signed-in member's own effective permissions in one store. */
export const myPermissionsSchema = z.object({
  isOwner: z.boolean(),
  role: storeRoleSchema.nullable(),
  grants: responseGrantsSchema,
});
export type MyPermissions = z.output<typeof myPermissionsSchema>;

/**
 * A grant its giver could no longer give with their current rights. `granterGrant` is what the
 * giver holds on that section now, so a revoke can lower the grant to it.
 */
export const staleGrantSchema = z.object({
  targetMemberId: uuidSchema,
  targetName: z.string(),
  section: sectionSchema,
  grant: levelGrantSchema,
  grantedBy: z.object({ memberId: uuidSchema, name: z.string() }),
  granterGrant: levelGrantSchema,
  reason: staleGrantReasonSchema,
});
export type StaleGrant = z.output<typeof staleGrantSchema>;

/** Permission review list; entries with a section or reason this client does not know are dropped. */
export const staleGrantListSchema = droppingUnknown(z.array(staleGrantSchema), {
  section: sections,
  reason: staleGrantReasons,
});
