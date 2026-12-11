import { z } from 'zod';
import { businessStatusSchema } from './businesses.js';
import { uuidSchema } from './primitives.js';
import { storeStatusSchema } from './stores.js';

/** Role a member holds in one store. */
export const storeRoleSchema = z.enum(['owner', 'manager', 'worker']);
export type StoreRole = z.output<typeof storeRoleSchema>;

/** One business the signed-in user belongs to, with the stores and roles they hold in it. */
export const membershipSchema = z.object({
  business: z.object({
    id: uuidSchema,
    displayName: z.string(),
    status: businessStatusSchema,
  }),
  memberId: uuidSchema,
  isOwner: z.boolean(),
  clockCode: z.number().int(),
  stores: z.array(
    z.object({
      id: uuidSchema,
      name: z.string(),
      role: storeRoleSchema,
      status: storeStatusSchema,
    }),
  ),
});
export type Membership = z.output<typeof membershipSchema>;
