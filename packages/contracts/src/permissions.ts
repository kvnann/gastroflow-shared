import { permissionLevels, sections } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { uuidSchema } from './primitives.js';

export const sectionSchema = z.enum(sections);
export const permissionLevelSchema = z.enum(permissionLevels);

/** Permission level on one section plus the right to hand that section on to others. */
export const grantSchema = z.object({
  section: sectionSchema,
  level: permissionLevelSchema,
  canGrant: z.boolean(),
});
export type GrantInput = z.output<typeof grantSchema>;

const uniqueSections = (grants: { section: string }[]): boolean =>
  new Set(grants.map((g) => g.section)).size === grants.length;

/** All grants of one member in one store; carries exactly one entry per section. */
export const memberPermissionsSchema = z.object({
  memberId: uuidSchema,
  storeId: uuidSchema,
  role: z.enum(['manager', 'worker']),
  grants: z
    .array(grantSchema)
    .refine(
      (grants) => uniqueSections(grants) && grants.length === sections.length,
      'Exactly one grant per section is required',
    ),
});
export type MemberPermissions = z.output<typeof memberPermissionsSchema>;

/** Partial set of grants to change; sections not listed stay untouched. */
export const putPermissionsRequestSchema = z.object({
  grants: z.array(grantSchema).min(1).refine(uniqueSections, 'Sections must be unique'),
});
export type PutPermissionsRequest = z.output<typeof putPermissionsRequestSchema>;

/** The signed-in member's own effective permissions in one store. */
export const myPermissionsSchema = z.object({
  isOwner: z.boolean(),
  role: z.enum(['manager', 'worker']).nullable(),
  grants: z.array(grantSchema),
});
export type MyPermissions = z.output<typeof myPermissionsSchema>;

/** A grant its giver could no longer give with their current rights. */
export const staleGrantSchema = z.object({
  targetMemberId: uuidSchema,
  targetName: z.string(),
  section: sectionSchema,
  grant: z.object({ level: permissionLevelSchema, canGrant: z.boolean() }),
  grantedBy: z.object({ memberId: uuidSchema, name: z.string() }),
  reason: z.enum(['NO_GRANT_RIGHT', 'EXCEEDS_OWN_LEVEL']),
});
export type StaleGrant = z.output<typeof staleGrantSchema>;
