import { storeRoles } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { pageLimitSchema } from './pagination.js';
import { instantSchema, isoDateSchema, uuidSchema } from './primitives.js';

/** Role a member can be assigned to a store; ownership is a business-level flag instead. */
export const storeRoleSchema = z.enum(storeRoles);
export type StoreRole = z.output<typeof storeRoleSchema>;

export const memberStatusSchema = z.enum(['active', 'left']);

/** A person working for the business, with the stores they are assigned to. */
export const memberSchema = z.object({
  id: uuidSchema,
  userId: uuidSchema,
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  isOwner: z.boolean(),
  clockCode: z.number().int(),
  status: memberStatusSchema,
  birthDate: isoDateSchema.nullable(),
  joinedAt: instantSchema,
  leftOn: isoDateSchema.nullable(),
  stores: z.array(z.object({ storeId: uuidSchema, role: storeRoleSchema, active: z.boolean() })),
});
export type Member = z.output<typeof memberSchema>;

/** Filters and paging for the member list. */
export const memberListQuerySchema = z.object({
  storeId: uuidSchema.optional(),
  status: memberStatusSchema.optional(),
  search: z.string().max(80).optional(),
  cursor: z.string().optional(),
  limit: pageLimitSchema,
});
export type MemberListQuery = z.input<typeof memberListQuerySchema>;

/**
 * Partial update of a member's personal data; `birthDate: null` clears it. An empty object is
 * rejected so a request always changes something (and never audits a no-op).
 */
export const updateMemberRequestSchema = z
  .object({ birthDate: isoDateSchema.nullable().optional() })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'At least one field is required',
  );
export type UpdateMemberRequest = z.input<typeof updateMemberRequestSchema>;

/** Marks a member as having left on the given calendar day. */
export const leaveMemberRequestSchema = z.object({ leftOn: isoDateSchema });
export type LeaveMemberRequest = z.input<typeof leaveMemberRequestSchema>;

/** Role to assign in the store addressed by the path. */
export const assignStoreRequestSchema = z.object({ role: storeRoleSchema });
export type AssignStoreRequest = z.input<typeof assignStoreRequestSchema>;

/** Member to promote to owner. */
export const addOwnerRequestSchema = z.object({ memberId: uuidSchema });
export type AddOwnerRequest = z.input<typeof addOwnerRequestSchema>;

/** Four-digit clock-in PIN; the "too simple" rule is enforced by the server so its message can be specific. */
export const setPinRequestSchema = z.object({ pin: z.string().regex(/^\d{4}$/) });
export type SetPinRequest = z.input<typeof setPinRequestSchema>;
