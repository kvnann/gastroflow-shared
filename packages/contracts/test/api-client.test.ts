import { describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import {
  ApiError,
  defineEndpoint,
  createApiClient,
  createMemoryTokenStore,
  endpoints,
  type TokenStore,
} from '../src/index.js';

const me = endpoints.me.get;
const meBody = {
  id: '3f0c2a52-6f0e-4f43-9a52-1f3b2f1d9c11',
  email: 'anna@example.com',
  firstName: 'Anna',
  lastName: 'Beispiel',
  locale: 'de',
  emailVerified: true,
  twoFactorEnabled: false,
  isPlatformAdmin: false,
};
const tokens = {
  userId: meBody.id,
  accessToken: 'new-access',
  accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
};

interface Call {
  path: string;
  query: string;
  init: RequestInit;
  headers: Record<string, string>;
  body: unknown;
}

type Handler = (call: Call, index: number) => Response | Promise<Response>;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function setup(
  handler: Handler,
  options: {
    clientKind?: 'web' | 'mobile';
    store?: TokenStore;
    locale?: () => 'de' | 'en';
    deviceToken?: () => string | null;
  } = {},
) {
  const calls: Call[] = [];
  const fetchFn = vi.fn((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const call: Call = {
      path: url.pathname,
      query: url.search,
      init: init ?? {},
      headers: Object.fromEntries(
        Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [
          k.toLowerCase(),
          v,
        ]),
      ),
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    };
    calls.push(call);
    return Promise.resolve(handler(call, calls.length - 1));
  });
  const store = options.store ?? createMemoryTokenStore();
  const clear = vi.spyOn(store, 'clear');
  const setTokens = vi.spyOn(store, 'setTokens');
  const onSessionExpired = vi.fn();
  const client = createApiClient({
    baseUrl: 'https://api.example.com',
    clientKind: options.clientKind ?? 'web',
    tokenStore: store,
    fetchFn: fetchFn,
    onSessionExpired,
    ...(options.locale ? { locale: options.locale } : {}),
    ...(options.deviceToken ? { deviceToken: options.deviceToken } : {}),
  });
  return { client, calls, store, clear, setTokens, onSessionExpired, fetchFn };
}

const unauthorized = () => json(401, { code: 'UNAUTHENTICATED', message: 'expired' });

function refreshFlow(): Handler {
  return (call, index) => {
    if (call.path === '/v1/auth/refresh') return json(200, tokens);
    return index === 0 ? unauthorized() : json(200, meBody);
  };
}

describe('api client', () => {
  test('sends a numeric query limit as a string and keeps it typed', async () => {
    const { client, calls } = setup(() => json(200, { items: [], nextCursor: null }));
    const params = { businessId: meBody.id };
    await client.call(endpoints.members.list, { params, query: { limit: 20 } });
    expect(calls[0]?.query).toBe('?limit=20');
    await expect(
      // @ts-expect-error limit must stay a number or numeric string, not an arbitrary value
      client.call(endpoints.members.list, { params, query: { limit: {} } }),
    ).rejects.toThrow();
  });
  test('parses a successful response', async () => {
    const { client, calls } = setup(() => json(200, meBody));
    await expect(client.call(me, {})).resolves.toEqual(meBody);
    expect(calls[0]?.path).toBe('/v1/me');
    expect(calls[0]?.init.method).toBe('GET');
  });

  test('pay override lookup round-trips "no override" and an override', async () => {
    const params = { businessId: meBody.id, memberId: meBody.id, storeId: meBody.id };
    const override = {
      memberId: meBody.id,
      storeId: meBody.id,
      hourlyRateCents: 1600,
      validFrom: '2026-03-01',
    };
    const none = setup(() => json(200, { payOverride: null }));
    await expect(none.client.call(endpoints.payOverrides.get, { params })).resolves.toEqual({
      payOverride: null,
    });
    const some = setup(() => json(200, { payOverride: override }));
    await expect(some.client.call(endpoints.payOverrides.get, { params })).resolves.toEqual({
      payOverride: override,
    });
  });

  test('null and empty bodies parse as an empty object', async () => {
    for (const body of ['null', '']) {
      const { client } = setup(() => new Response(body, { status: 200 }));
      await expect(client.call(endpoints.auth.logout, { body: {} })).resolves.toEqual({});
      const lookup = setup(() => new Response(body, { status: 200 }));
      await expect(
        lookup.client.call(endpoints.payOverrides.get, {
          params: { businessId: meBody.id, memberId: meBody.id, storeId: meBody.id },
        }),
      ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    }
  });

  test('an error with a code this client does not know keeps its status', async () => {
    const { client } = setup(() => json(409, { code: 'SHIFT_LOCKED', message: 'locked' }));
    await expect(client.call(me, {})).rejects.toMatchObject({
      status: 409,
      code: 'INTERNAL',
      message: 'locked',
    });
  });

  test('rejects a response that breaks the schema with INVALID_RESPONSE', async () => {
    const { client } = setup(() => json(200, { id: 1 }));
    await expect(client.call(me, {})).rejects.toMatchObject({
      status: 200,
      code: 'INVALID_RESPONSE',
    });
  });

  test('401 with an unknown error code neither refreshes nor expires the session', async () => {
    const { client, calls, store, onSessionExpired } = setup(() =>
      json(401, { code: 'SOMETHING_NEW', message: 'nope' }),
    );
    await store.setTokens({ accessToken: 'old' });
    await expect(client.call(me, {})).rejects.toMatchObject({ status: 401, code: 'INTERNAL' });
    expect(calls.map((c) => c.path)).toEqual(['/v1/me']);
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(store.getAccessToken()).toBe('old');
  });

  test('refreshes once and retries after 401', async () => {
    const { client, calls, store, setTokens } = setup(refreshFlow());
    await store.setTokens({ accessToken: 'old' });
    setTokens.mockClear();
    await expect(client.call(me, {})).resolves.toEqual(meBody);
    expect(calls.map((c) => c.path)).toEqual(['/v1/me', '/v1/auth/refresh', '/v1/me']);
    expect(calls[0]?.headers.authorization).toBe('Bearer old');
    expect(calls[2]?.headers.authorization).toBe('Bearer new-access');
    expect(setTokens).toHaveBeenCalledExactlyOnceWith(
      { accessToken: 'new-access' },
      { userId: meBody.id },
    );
  });

  test('three parallel 401s trigger exactly one refresh', async () => {
    const { client, calls } = setup((call) => {
      if (call.path === '/v1/auth/refresh') return json(200, tokens);
      return call.headers.authorization === 'Bearer new-access'
        ? json(200, meBody)
        : unauthorized();
    });
    const results = await Promise.all([
      client.call(me, {}),
      client.call(me, {}),
      client.call(me, {}),
    ]);
    expect(results).toEqual([meBody, meBody, meBody]);
    expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
    expect(calls).toHaveLength(7);
  });

  test('failed refresh clears tokens and reports session expiry once', async () => {
    const { client, clear, onSessionExpired } = setup(() => unauthorized());
    await expect(Promise.all([client.call(me, {}), client.call(me, {})])).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(clear).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  test('401 on a public endpoint does not refresh', async () => {
    const { client, calls } = setup(() =>
      json(401, { code: 'INVALID_CREDENTIALS', message: 'nope' }),
    );
    await expect(
      client.call(endpoints.auth.login, {
        body: { email: 'a@example.com', password: 'x'.repeat(12) },
      }),
    ).rejects.toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect(calls.map((c) => c.path)).toEqual(['/v1/auth/login']);
  });

  test('web client sends credentials and X-Client header', async () => {
    const { client, calls } = setup(() => json(200, meBody));
    await client.call(me);
    expect(calls[0]?.init.credentials).toBe('include');
    expect(calls[0]?.headers['x-client']).toBe('web');
  });

  test('network failure becomes NETWORK_ERROR with status 0', async () => {
    const { client } = setup(() => {
      throw new TypeError('failed to fetch');
    });
    await expect(client.call(me, {})).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  test('mobile refresh sends the stored refresh token and stores the rotated one', async () => {
    const { client, calls, store, setTokens } = setup(
      (call, index) => {
        if (call.path === '/v1/auth/refresh') return json(200, { ...tokens, refreshToken: 'r2' });
        return index === 0 ? unauthorized() : json(200, meBody);
      },
      { clientKind: 'mobile' },
    );
    await store.setTokens({ accessToken: 'old', refreshToken: 'r1' });
    setTokens.mockClear();
    await client.call(me, {});
    expect(calls[1]?.body).toEqual({ refreshToken: 'r1' });
    expect(calls[0]?.init.credentials).toBeUndefined();
    expect(calls[0]?.headers['x-client']).toBe('mobile');
    expect(setTokens).toHaveBeenCalledWith(
      { accessToken: 'new-access', refreshToken: 'r2' },
      { userId: meBody.id },
    );
  });

  test('web refresh sends an empty body', async () => {
    const { client, calls } = setup(refreshFlow());
    await client.call(me, {});
    expect(calls[1]?.body).toEqual({});
    expect(calls[1]?.init.credentials).toBe('include');
  });

  test('mobile without a stored refresh token skips the network call and expires the session', async () => {
    const { client, calls, clear, onSessionExpired } = setup(() => unauthorized(), {
      clientKind: 'mobile',
    });
    await expect(client.call(me, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(calls.map((c) => c.path)).toEqual(['/v1/me']);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  test('a 401 on the retry does not refresh again', async () => {
    const { client, calls, clear, onSessionExpired } = setup((call) =>
      call.path === '/v1/auth/refresh' ? json(200, tokens) : unauthorized(),
    );
    await expect(client.call(me, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(calls.map((c) => c.path)).toEqual(['/v1/me', '/v1/auth/refresh', '/v1/me']);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  test('invalid body fails before any network call', async () => {
    const { client, fetchFn } = setup(() => json(200, tokens));
    const error: unknown = await client
      .call(endpoints.auth.login, { body: { email: 'not-an-email', password: 'x' } })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'VALIDATION_FAILED' });
    expect((error as ApiError).details).toBeInstanceOf(Array);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  test('sends json body, content type and accept-language', async () => {
    const { client, calls } = setup(() => json(200, meBody), { locale: () => 'en' });
    await client.call(endpoints.me.update, { body: { firstName: 'Anna' } });
    expect(calls[0]?.headers['content-type']).toBe('application/json');
    expect(calls[0]?.headers['accept-language']).toBe('en');
    expect(calls[0]?.body).toEqual({ firstName: 'Anna' });
  });

  test('omits content type without a body', async () => {
    const { client, calls } = setup(() => json(200, meBody));
    await client.call(me, {});
    expect(calls[0]?.headers['content-type']).toBeUndefined();
    expect(calls[0]?.headers['accept-language']).toBeUndefined();
  });

  test('non-2xx without an error envelope becomes INTERNAL', async () => {
    const { client } = setup(() => new Response('<html>bad gateway</html>', { status: 502 }));
    await expect(client.call(me, {})).rejects.toMatchObject({ status: 502, code: 'INTERNAL' });
  });

  test('error envelope is mapped with details and requestId', async () => {
    const { client } = setup(() =>
      json(409, { code: 'CONFLICT', message: 'dup', details: { a: 1 }, requestId: 'req-1' }),
    );
    await expect(client.call(me, {})).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: 'dup',
      details: { a: 1 },
      requestId: 'req-1',
    });
  });

  test('204 and empty bodies parse as an empty object', async () => {
    const { client } = setup(() => new Response(null, { status: 204 }));
    await expect(client.call(endpoints.auth.resendVerification, {})).resolves.toEqual({});
  });

  test('serialises query params and path params', async () => {
    const endpoint = {
      method: 'GET',
      path: '/v1/things/:id',
      auth: 'public',
      params: z.object({ id: z.string() }),
      query: z.object({
        page: z.number().optional(),
        flag: z.boolean().optional(),
        q: z.string().optional(),
      }),
      response: z.object({}),
    } as const;
    const { client, calls } = setup(() => json(200, {}));
    await client.call(endpoint, {
      params: { id: 'a b' },
      query: { page: 2, flag: true, q: undefined },
    });
    expect(calls[0]?.path).toBe('/v1/things/a%20b');
    expect(calls[0]?.query).toBe('?page=2&flag=true');
  });
});

describe('401 responses that are not an expired session', () => {
  const twoFactor = endpoints.auth.twoFactorEnable;

  test('a business 401 on an authenticated endpoint is returned as is', async () => {
    const { client, calls, store, clear, onSessionExpired } = setup(() =>
      json(401, { code: 'TOTP_INVALID', message: 'wrong code', requestId: 'req-9' }),
    );
    await store.setTokens({ accessToken: 'old' });
    await expect(
      client.call(twoFactor, { body: { code: '123456', password: 'secret' } }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'TOTP_INVALID',
      message: 'wrong code',
      requestId: 'req-9',
    });
    expect(calls.map((c) => c.path)).toEqual(['/v1/auth/2fa/enable']);
    expect(clear).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  test('twoFactorEnable sends the password with the code', async () => {
    const { client, calls, store } = setup(() =>
      json(401, { code: 'INVALID_CREDENTIALS', message: 'wrong password' }),
    );
    await store.setTokens({ accessToken: 'old' });
    await expect(
      client.call(twoFactor, { body: { code: '123456', password: 'secret' } }),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(calls[0]?.body).toEqual({ code: '123456', password: 'secret' });
  });

  test('twoFactorEnable without a password fails before any network call', async () => {
    const { client, calls } = setup(() => json(200, {}));
    // @ts-expect-error the password is required by the contract
    await expect(client.call(twoFactor, { body: { code: '123456' } })).rejects.toBeDefined();
    expect(calls).toHaveLength(0);
  });

  test('a business 401 on the retry is returned as is without expiring the session', async () => {
    const { client, calls, store, onSessionExpired } = setup((call, index) => {
      if (call.path === '/v1/auth/refresh') return json(200, tokens);
      return index === 0 ? unauthorized() : json(401, { code: 'TOTP_INVALID', message: 'wrong' });
    });
    await store.setTokens({ accessToken: 'old' });
    await expect(
      client.call(twoFactor, { body: { code: '123456', password: 'secret' } }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'TOTP_INVALID',
    });
    expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  test('a 401 with a non-JSON body still refreshes', async () => {
    const { client, calls, store } = setup((call, index) => {
      if (call.path === '/v1/auth/refresh') return json(200, tokens);
      return index === 0 ? new Response('Unauthorized', { status: 401 }) : json(200, meBody);
    });
    await store.setTokens({ accessToken: 'old' });
    await expect(client.call(me, {})).resolves.toEqual(meBody);
    expect(calls.map((c) => c.path)).toEqual(['/v1/me', '/v1/auth/refresh', '/v1/me']);
  });
});

describe('refreshSession', () => {
  test('concurrent calls share one network refresh', async () => {
    const { client, calls, store } = setup(() => json(200, tokens));
    await store.setTokens({ accessToken: 'old' });
    await expect(Promise.all([client.refreshSession(), client.refreshSession()])).resolves.toEqual([
      true,
      true,
    ]);
    expect(calls.map((c) => c.path)).toEqual(['/v1/auth/refresh']);
    expect(store.getAccessToken()).toBe('new-access');
  });

  test('resolves false and expires the session when the refresh is rejected', async () => {
    const { client, onSessionExpired } = setup(() => unauthorized());
    await expect(client.refreshSession()).resolves.toBe(false);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  test('rejects on a network failure and keeps the tokens', async () => {
    const { client, store, onSessionExpired } = setup(() => {
      throw new TypeError('offline');
    });
    await store.setTokens({ accessToken: 'old' });
    await expect(client.refreshSession()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(store.getAccessToken()).toBe('old');
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
});

describe('session expiry re-arming', () => {
  test('refreshSession reports expiry again after the app stores new tokens', async () => {
    const { client, store, onSessionExpired } = setup(() => unauthorized());
    await store.setTokens({ accessToken: 'old' });
    await expect(client.call(me, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    await store.setTokens({ accessToken: 'logged-in-again' });
    await expect(client.refreshSession()).resolves.toBe(false);
    expect(onSessionExpired).toHaveBeenCalledTimes(2);
    expect(store.getAccessToken()).toBeNull();
  });

  test('reports expiry again after the app stores new tokens', async () => {
    const { client, store, onSessionExpired } = setup(() => unauthorized());
    await store.setTokens({ accessToken: 'old' });
    await expect(client.call(me, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    await store.setTokens({ accessToken: 'logged-in-again' });
    await expect(client.call(me, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(onSessionExpired).toHaveBeenCalledTimes(2);
  });
});

describe('optional query', () => {
  const list = defineEndpoint({
    method: 'GET',
    path: '/v1/things',
    auth: 'user',
    query: z.object({ search: z.string().optional() }),
    response: z.object({}),
  });

  test('an endpoint with only optional query fields accepts no input', async () => {
    const { client, calls } = setup(() => json(200, {}));
    await expect(client.call(list)).resolves.toEqual({});
    expect(calls[0]?.query).toBe('');
  });
});

describe('refresh failures that are not authentication rejections', () => {
  async function failing(refresh: Handler) {
    const ctx = setup((call, index) =>
      call.path === '/v1/auth/refresh' ? refresh(call, index) : unauthorized(),
    );
    await ctx.store.setTokens({ accessToken: 'old' });
    return ctx;
  }

  test('network failure keeps tokens and rejects every waiter with NETWORK_ERROR', async () => {
    const { client, store, clear, onSessionExpired } = await failing(() => {
      throw new TypeError('offline');
    });
    const results = await Promise.allSettled([client.call(me, {}), client.call(me, {})]);
    for (const r of results) {
      expect(r).toMatchObject({ status: 'rejected', reason: { status: 0, code: 'NETWORK_ERROR' } });
    }
    expect(clear).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(store.getAccessToken()).toBe('old');
  });

  test('503 during refresh keeps tokens and rejects waiters with that error', async () => {
    const { client, store, clear, onSessionExpired } = await failing(() =>
      json(503, { code: 'INTERNAL', message: 'down' }),
    );
    const results = await Promise.allSettled([client.call(me, {}), client.call(me, {})]);
    for (const r of results) {
      expect(r).toMatchObject({ status: 'rejected', reason: { status: 503, code: 'INTERNAL' } });
    }
    expect(clear).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(store.getAccessToken()).toBe('old');
  });

  test('403 during refresh expires the session', async () => {
    const { client, clear, onSessionExpired } = await failing(() =>
      json(403, { code: 'FORBIDDEN', message: 'no' }),
    );
    await expect(client.call(me, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(clear).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  test('a later call after a network failure refreshes again', async () => {
    let offline = true;
    const { client, calls } = setup((call) => {
      if (call.path === '/v1/auth/refresh') {
        if (offline) throw new TypeError('offline');
        return json(200, tokens);
      }
      return call.headers.authorization === 'Bearer new-access'
        ? json(200, meBody)
        : unauthorized();
    });
    await expect(client.call(me, {})).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    offline = false;
    await expect(client.call(me, {})).resolves.toEqual(meBody);
    expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(2);
  });
});

describe('late 401 from a request sent with a stale token', () => {
  function next(queue: { promise: Promise<Response> }[]): Promise<Response> {
    const item = queue.shift();
    if (!item) throw new Error('unexpected extra request');
    return item.promise;
  }

  function deferred() {
    let resolve!: (response: Response) => void;
    const promise = new Promise<Response>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  test('after a failed refresh it neither refreshes nor expires the session again', async () => {
    const late = deferred();
    const first = deferred();
    const pending = [first, late];
    const { client, calls, store, clear, onSessionExpired } = setup((call) =>
      call.path === '/v1/auth/refresh' ? unauthorized() : next(pending),
    );
    await store.setTokens({ accessToken: 'old' });
    clear.mockClear();
    const a = client.call(me, {});
    const b = client.call(me, {});
    first.resolve(unauthorized());
    await expect(a).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    late.resolve(unauthorized());
    await expect(b).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  test('after a successful refresh it retries once with the new token', async () => {
    const late = deferred();
    const first = deferred();
    const pending = [first, late];
    const { client, calls, store } = setup((call) => {
      if (call.path === '/v1/auth/refresh') return json(200, tokens);
      return call.headers.authorization === 'Bearer new-access' ? json(200, meBody) : next(pending);
    });
    await store.setTokens({ accessToken: 'old' });
    const a = client.call(me, {});
    const b = client.call(me, {});
    first.resolve(unauthorized());
    await expect(a).resolves.toEqual(meBody);
    late.resolve(unauthorized());
    await expect(b).resolves.toEqual(meBody);
    expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
    expect(calls.filter((c) => c.headers.authorization === 'Bearer new-access')).toHaveLength(2);
  });
});

describe('memory token store', () => {
  test('keeps and clears both tokens', async () => {
    const store = createMemoryTokenStore();
    expect(store.getAccessToken()).toBeNull();
    await store.setTokens({ accessToken: 'a', refreshToken: 'r' });
    expect(store.getAccessToken()).toBe('a');
    await expect(store.getRefreshToken()).resolves.toBe('r');
    await store.setTokens({ accessToken: 'b' });
    await expect(store.getRefreshToken()).resolves.toBe('r');
    await store.clear();
    expect(store.getAccessToken()).toBeNull();
    await expect(store.getRefreshToken()).resolves.toBeNull();
  });
});

describe('device auth', () => {
  const deviceToken = 'd'.repeat(48);

  test('a kiosk endpoint sends the device token and never the user token', async () => {
    const store = createMemoryTokenStore();
    await store.setTokens({ accessToken: 'user-access' }, { userId: meBody.id });
    const { client, calls } = setup(
      () =>
        json(200, {
          deviceId: meBody.id,
          deviceName: 'Tresen',
          businessId: meBody.id,
          businessName: 'Cafe Nord',
          storeId: meBody.id,
          storeName: 'Cafe Nord Mitte',
          timezone: 'Europe/Berlin',
          serverTime: '2026-12-14T08:00:00Z',
        }),
      { store, deviceToken: () => deviceToken },
    );
    await client.call(endpoints.kiosk.device);
    expect(calls[0]?.headers.authorization).toBe(`Device ${deviceToken}`);
  });

  test('a user endpoint never sends the device token', async () => {
    const { client, calls } = setup(() => json(200, meBody), { deviceToken: () => deviceToken });
    await client.call(me, {});
    expect(calls[0]?.headers.authorization).toBeUndefined();
    const store = createMemoryTokenStore();
    await store.setTokens({ accessToken: 'user-access' }, { userId: meBody.id });
    const withUser = setup(() => json(200, meBody), { store, deviceToken: () => deviceToken });
    await withUser.client.call(me, {});
    expect(withUser.calls[0]?.headers.authorization).toBe('Bearer user-access');
  });

  test('a public endpoint sends no authorization', async () => {
    const { client, calls } = setup(
      () => json(401, { code: 'KIOSK_PAIRING_INVALID', message: 'x' }),
      {
        deviceToken: () => deviceToken,
      },
    );
    await expect(
      client.call(endpoints.kiosk.pair, { body: { code: '123456', platform: 'ios' } }),
    ).rejects.toMatchObject({ code: 'KIOSK_PAIRING_INVALID' });
    expect(calls[0]?.headers.authorization).toBeUndefined();
  });

  test('a 401 on a device endpoint neither refreshes nor ends the user session', async () => {
    const store = createMemoryTokenStore();
    await store.setTokens({ accessToken: 'user-access' }, { userId: meBody.id });
    const { client, calls, onSessionExpired, clear } = setup(
      () => json(401, { code: 'KIOSK_DEVICE_REVOKED', message: 'revoked' }),
      { store, deviceToken: () => deviceToken },
    );
    await expect(client.call(endpoints.kiosk.roster)).rejects.toMatchObject({
      status: 401,
      code: 'KIOSK_DEVICE_REVOKED',
    });
    expect(calls).toHaveLength(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  test('a device 401 without a body does not refresh either', async () => {
    const { client, calls, onSessionExpired } = setup(() => new Response('', { status: 401 }), {
      deviceToken: () => deviceToken,
    });
    await expect(client.call(endpoints.kiosk.roster)).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  test('without a token no authorization header is sent', async () => {
    const { client, calls } = setup(() => json(401, { code: 'UNAUTHENTICATED', message: 'x' }), {
      deviceToken: () => null,
    });
    await expect(client.call(endpoints.kiosk.roster)).rejects.toThrow();
    expect(calls[0]?.headers.authorization).toBeUndefined();
  });
});
