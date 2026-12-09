import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { apiErrorSchema, cursorPageSchema, errorCodes } from '../src/index.js';

describe('errors', () => {
  test('apiError requires a known code', () => {
    expect(apiErrorSchema.safeParse({ code: 'NOPE', message: 'x' }).success).toBe(false);
    expect(apiErrorSchema.safeParse({ code: 'NOT_FOUND', message: 'x' }).success).toBe(true);
  });
  test('apiError accepts optional details and requestId', () => {
    const parsed = apiErrorSchema.parse({
      code: 'VALIDATION_FAILED',
      message: 'bad',
      details: { field: 'email' },
      requestId: 'req-1',
    });
    expect(parsed.requestId).toBe('req-1');
  });
  test('errorCodes lists every code once', () => {
    expect(new Set(errorCodes).size).toBe(errorCodes.length);
    expect(errorCodes).toHaveLength(18);
  });
});

describe('cursorPage', () => {
  const schema = cursorPageSchema(z.object({ id: z.string() }));
  test('accepts items with a nullable cursor', () => {
    expect(schema.safeParse({ items: [{ id: 'a' }], nextCursor: null }).success).toBe(true);
    expect(schema.safeParse({ items: [], nextCursor: 'abc' }).success).toBe(true);
  });
  test('rejects invalid items or missing cursor', () => {
    expect(schema.safeParse({ items: [{ id: 1 }], nextCursor: null }).success).toBe(false);
    expect(schema.safeParse({ items: [] }).success).toBe(false);
  });
});
