import { describe, expect, test } from 'vitest';
import {
  endpoints,
  loginRequestSchema,
  registerRequestSchema,
  tokenResponseSchema,
  updateMeRequestSchema,
} from '../src/index.js';

describe('auth schemas', () => {
  const login = { email: 'a@example.com', password: 'x'.repeat(10) };

  test('login totp must be 6 digits', () => {
    expect(loginRequestSchema.safeParse({ ...login, totpCode: '12345' }).success).toBe(false);
    expect(loginRequestSchema.safeParse({ ...login, totpCode: '123456' }).success).toBe(true);
    expect(loginRequestSchema.safeParse(login).success).toBe(true);
  });

  test('register enforces name length and locale', () => {
    const base = { ...login, firstName: 'Ada', lastName: 'Lovelace', locale: 'de' };
    expect(registerRequestSchema.safeParse(base).success).toBe(true);
    expect(registerRequestSchema.safeParse({ ...base, firstName: '' }).success).toBe(false);
    expect(registerRequestSchema.safeParse({ ...base, lastName: 'x'.repeat(81) }).success).toBe(
      false,
    );
    expect(registerRequestSchema.safeParse({ ...base, locale: 'fr' }).success).toBe(false);
  });

  test('token response requires an ISO datetime', () => {
    const ok = { accessToken: 't', accessTokenExpiresAt: '2030-01-01T00:00:00.000Z' };
    expect(tokenResponseSchema.safeParse(ok).success).toBe(true);
    expect(tokenResponseSchema.safeParse({ ...ok, accessTokenExpiresAt: 'tomorrow' }).success).toBe(
      false,
    );
  });
});

describe('me schemas', () => {
  test('updateMe rejects an empty object', () => {
    expect(updateMeRequestSchema.safeParse({}).success).toBe(false);
    expect(updateMeRequestSchema.safeParse({ firstName: 'Ada' }).success).toBe(true);
  });
});

describe('endpoint table', () => {
  test('routes and auth modes', () => {
    expect(endpoints.auth.register).toMatchObject({
      method: 'POST',
      path: '/v1/auth/register',
      auth: 'public',
    });
    expect(endpoints.auth.twoFactorDisable).toMatchObject({
      path: '/v1/auth/2fa/disable',
      auth: 'user',
    });
    expect(endpoints.auth.resendVerification.auth).toBe('user');
    expect(endpoints.me.update).toMatchObject({ method: 'PATCH', path: '/v1/me', auth: 'user' });
  });
});
