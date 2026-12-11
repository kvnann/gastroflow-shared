import { z } from 'zod';
import { businessStatusSchema } from './businesses.js';
import { pageLimitSchema } from './pagination.js';
import { emailSchema, uuidSchema } from './primitives.js';

/** Business as seen by platform administrators. */
export const platformBusinessSchema = z.object({
  id: uuidSchema,
  displayName: z.string(),
  legalName: z.string(),
  status: businessStatusSchema,
  createdAt: z.iso.datetime({ offset: true }),
  storeCount: z.number().int().nonnegative(),
  memberCount: z.number().int().nonnegative(),
  owners: z.array(z.object({ name: z.string(), email: emailSchema })),
});
export type PlatformBusiness = z.output<typeof platformBusinessSchema>;

export const platformBusinessListQuerySchema = z.object({
  query: z.string().max(80).optional(),
  cursor: z.string().optional(),
  limit: pageLimitSchema,
});

export const suspendBusinessRequestSchema = z.object({ reason: z.string().min(1).max(500) });
