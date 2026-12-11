import { z } from 'zod';
import { pageLimitSchema } from './pagination.js';
import { uuidSchema } from './primitives.js';

export const auditEntrySchema = z.object({
  id: uuidSchema,
  storeId: uuidSchema.nullable(),
  actor: z.object({ userId: uuidSchema, name: z.string() }),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  // Required keys: `z.unknown()` alone would make them optional in the inferred type.
  before: z.unknown().refine((v) => v !== undefined, { error: 'required' }),
  after: z.unknown().refine((v) => v !== undefined, { error: 'required' }),
  reason: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type AuditEntry = z.output<typeof auditEntrySchema>;

/** Filters and paging for the audit log. */
export const auditQuerySchema = z.object({
  storeId: uuidSchema.optional(),
  action: z.string().max(80).optional(),
  entityType: z.string().max(80).optional(),
  entityId: z.string().max(80).optional(),
  cursor: z.string().optional(),
  limit: pageLimitSchema,
});
export type AuditQuery = z.input<typeof auditQuerySchema>;
