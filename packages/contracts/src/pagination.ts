import { z } from 'zod';

/** Builds the cursor-paginated list envelope for the given item schema. */
export function cursorPageSchema<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}
