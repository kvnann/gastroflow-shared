import { z } from 'zod';

/** Builds the cursor-paginated list envelope for the given item schema. */
export function cursorPageSchema<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}

/**
 * Page size query parameter, 1 to 100, default 50. Query values reach the server as strings, so
 * numeric strings are accepted; a union keeps the input type `number | string` where `z.coerce` would make it `unknown`.
 */
export const pageLimitSchema = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().min(1).max(100))
  .default(50);
