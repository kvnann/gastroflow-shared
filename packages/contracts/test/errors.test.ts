import { describe, expect, expectTypeOf, test } from 'vitest';
import { z } from 'zod';
import {
  apiErrorSchema,
  cursorPageSchema,
  errorCodes,
  type ApiErrorBody,
  type ErrorCode,
} from '../src/index.js';

describe('errors', () => {
  test('apiError reads a code this client does not know as INTERNAL', () => {
    expect(apiErrorSchema.parse({ code: 'SHIFT_LOCKED', message: 'x' }).code).toBe('INTERNAL');
    expect(apiErrorSchema.parse({ code: 'NOT_FOUND', message: 'x' }).code).toBe('NOT_FOUND');
    expect(apiErrorSchema.safeParse({ code: 1, message: 'x' }).success).toBe(false);
    expect(apiErrorSchema.safeParse({ message: 'x' }).success).toBe(false);
    expectTypeOf<ApiErrorBody['code']>().toEqualTypeOf<ErrorCode>();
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
    expect(errorCodes).toHaveLength(24);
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
