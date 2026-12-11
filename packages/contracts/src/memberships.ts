import { z } from 'zod';
import { businessStatusSchema } from './businesses.js';
import { uuidSchema } from './primitives.js';
import { storeStatusSchema } from './stores.js';

/** Role shown for a store in a membership; owners hold every store implicitly. */
export const membershipRoleSchema = z.enum(['owner', 'manager', 'worker']);
export type MembershipRole = z.output<typeof membershipRoleSchema>;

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
  /** Whether the member has set a kiosk PIN in this business; the PIN itself is never sent. */
  hasPin: z.boolean(),
  stores: z.array(
    z.object({
      id: uuidSchema,
      name: z.string(),
      role: membershipRoleSchema,
      status: storeStatusSchema,
    }),
  ),
});
export type Membership = z.output<typeof membershipSchema>;
