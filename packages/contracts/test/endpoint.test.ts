import { describe, expect, expectTypeOf, test } from 'vitest';
import { z } from 'zod';
import {
  allEndpoints,
  apiErrorSchema,
  buildPath,
  defineEndpoint,
  endpoints,
  type ApiClient,
  type EndpointInput,
  type EndpointOutput,
} from '../src/index.js';

describe('buildPath', () => {
  test('encodes params', () => {
    expect(buildPath('/v1/businesses/:businessId', { businessId: 'a b' })).toBe(
      '/v1/businesses/a%20b',
    );
  });

  test('throws on missing param', () => {
    expect(() => buildPath('/v1/stores/:storeId', {})).toThrow('Missing path param: storeId');
  });

  test('throws on empty param', () => {
    expect(() => buildPath('/v1/stores/:storeId', { storeId: '' })).toThrow(
      'Missing path param: storeId',
    );
  });

  test('replaces several params', () => {
    expect(buildPath('/v1/a/:x/b/:y', { x: '1', y: '2/3' })).toBe('/v1/a/1/b/2%2F3');
  });
});

describe('allEndpoints', () => {
  test('flattens nested trees of any depth', () => {
    const a = defineEndpoint({
      method: 'GET',
      path: '/v1/a',
      auth: 'public',
      response: z.object({}),
    });
    const b = defineEndpoint({
      method: 'GET',
      path: '/v1/b',
      auth: 'public',
      response: z.object({}),
    });
    expect(allEndpoints({ x: { y: { z: a } }, b })).toEqual([a, b]);
  });

  test('every endpoint path starts with /v1/', () => {
    const all = allEndpoints(endpoints);
    expect(all.length).toBe(103);
    for (const e of all) expect(e.path.startsWith('/v1/')).toBe(true);
  });
});

describe('endpoint types', () => {
  test('me.get takes no input keys', () => {
    // The generated empty object type is exactly what an input-less endpoint is meant to resolve to.
    /* eslint-disable @typescript-eslint/no-generated-empty-object-type */
    expectTypeOf<keyof EndpointInput<typeof endpoints.me.get>>().toEqualTypeOf<never>();
    expectTypeOf<EndpointInput<typeof endpoints.me.get>>().not.toHaveProperty('body');
    /* eslint-enable @typescript-eslint/no-generated-empty-object-type */
  });

  test('login requires a body', () => {
    type Input = EndpointInput<typeof endpoints.auth.login>;
    expectTypeOf<Input>().toHaveProperty('body');
    expectTypeOf<Input>().not.toHaveProperty('params');
    expectTypeOf<Input['body']['email']>().toEqualTypeOf<string>();
    expectTypeOf<object>().not.toExtend<Input>();
  });

  test('params and query keys appear when defined', () => {
    const e = defineEndpoint({
      method: 'GET',
      path: '/v1/things/:id',
      auth: 'user',
      params: z.object({ id: z.string() }),
      query: z.object({ q: z.string() }),
      response: z.object({ n: z.number() }),
    });
    expect(e.method).toBe('GET');
    expectTypeOf<EndpointInput<typeof e>>().toEqualTypeOf<{
      params: { id: string };
      query?: { q: string };
    }>();
    expectTypeOf<EndpointOutput<typeof e>>().toEqualTypeOf<{ n: number }>();
  });

  test('call() takes no input for endpoints without params, query or body', () => {
    // Compile-only: the function is never invoked, so no request is sent.
    const usage = async (client: ApiClient): Promise<void> => {
      await client.call(endpoints.me.get);
      await client.call(endpoints.me.get, {});
      await client.call(endpoints.auth.login, {
        body: { email: 'a@example.com', password: 'secret' },
      });
      // @ts-expect-error body is required for login
      await client.call(endpoints.auth.login);
    };
    expectTypeOf(usage).toBeFunction();
  });

  test('literal method, path and auth are preserved', () => {
    expectTypeOf(endpoints.auth.login.method).toEqualTypeOf<'POST'>();
    expectTypeOf(endpoints.auth.login.path).toEqualTypeOf<'/v1/auth/login'>();
    expectTypeOf(endpoints.me.get.auth).toEqualTypeOf<'user'>();
  });
});

describe('endpoint table', () => {
  // The client maps a JSON null or empty body to `{}`, so a response that may be null itself
  // could never be told apart from "no content"; nullable results go inside an object instead.
  test('no endpoint answers with a bare null', () => {
    for (const def of allEndpoints(endpoints)) {
      expect(def.response.safeParse(null).success, `${def.method} ${def.path}`).toBe(false);
    }
  });

  // The backend builds its OpenAPI document from these schemas; a transform on the side it
  // describes (input for requests, output for responses) cannot be represented and would throw.
  test('every schema can be described as JSON Schema', () => {
    for (const def of allEndpoints(endpoints)) {
      const where = `${def.method} ${def.path}`;
      expect(() => z.toJSONSchema(def.response, { io: 'output' }), where).not.toThrow();
      for (const part of [def.params, def.query, def.body]) {
        if (part) expect(() => z.toJSONSchema(part, { io: 'input' }), where).not.toThrow();
      }
    }
    expect(() => z.toJSONSchema(apiErrorSchema, { io: 'output' })).not.toThrow();
  });
});
