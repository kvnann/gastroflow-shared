import { z } from 'zod';
import { businessStatusSchema } from './businesses.js';
import { pageLimitSchema } from './pagination.js';
import { instantSchema, uuidSchema } from './primitives.js';

/** Business as seen by platform administrators. */
export const platformBusinessSchema = z.object({
  id: uuidSchema,
  displayName: z.string(),
  legalName: z.string(),
  status: businessStatusSchema,
  createdAt: instantSchema,
  storeCount: z.number().int().nonnegative(),
  memberCount: z.number().int().nonnegative(),
  // A plain string: one stored address the strict email check refuses must not fail the whole page.
  owners: z.array(z.object({ name: z.string(), email: z.string() })),
});
export type PlatformBusiness = z.output<typeof platformBusinessSchema>;

export const platformBusinessListQuerySchema = z.object({
  query: z.string().max(80).optional(),
  cursor: z.string().optional(),
  limit: pageLimitSchema,
});
export type PlatformBusinessListQuery = z.input<typeof platformBusinessListQuerySchema>;

export const suspendBusinessRequestSchema = z.object({ reason: z.string().min(1).max(500) });
export type SuspendBusinessRequest = z.input<typeof suspendBusinessRequestSchema>;
