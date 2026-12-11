import { z } from 'zod';
import { isoDateSchema, uuidSchema } from './primitives.js';

/** Role a member can be assigned to a store; ownership is a business-level flag instead. */
export const storeRoleSchema = z.enum(['manager', 'worker']);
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
  joinedAt: z.iso.datetime({ offset: true }),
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
  limit: z.number().int().min(1).max(100).default(50),
});
export type MemberListQuery = z.input<typeof memberListQuerySchema>;

export const updateMemberRequestSchema = z.object({
  birthDate: isoDateSchema.nullable().optional(),
});
export const leaveMemberRequestSchema = z.object({ leftOn: isoDateSchema });
export const assignStoreRequestSchema = z.object({ role: storeRoleSchema });
export const addOwnerRequestSchema = z.object({ memberId: uuidSchema });

/** Four-digit clock-in PIN; the "too simple" rule is enforced by the server so its message can be specific. */
export const setPinRequestSchema = z.object({ pin: z.string().regex(/^\d{4}$/) });
