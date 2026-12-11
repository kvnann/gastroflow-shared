import { describe, expect, expectTypeOf, test } from 'vitest';
import {
  businessSchema,
  endpoints,
  instantSchema,
  loginRequestSchema,
  profileFieldsSchema,
  registerRequestSchema,
  tokenResponseSchema,
  totpCodeSchema,
  twoFactorDisableRequestSchema,
  twoFactorEnableRequestSchema,
  updateMeRequestSchema,
  type LoginRequest,
  type Me,
  type RefreshRequest,
  type RegisterRequest,
  type TokenResponse,
  type TwoFactorSetupResponse,
  type UpdateMeRequest,
} from '../src/index.js';

const userId = '3f0c2a52-6f0e-4f43-9a52-1f3b2f1d9c11';

describe('exported form field schemas', () => {
  test('totpCodeSchema accepts exactly six digits', () => {
    expect(totpCodeSchema.safeParse('123456').success).toBe(true);
    expect(totpCodeSchema.safeParse('12345').success).toBe(false);
    expect(totpCodeSchema.safeParse('12345a').success).toBe(false);
  });

  test('profileFieldsSchema requires names of 1 to 80 characters', () => {
    const ok = { firstName: 'Mia', lastName: 'Schneider' };
    expect(profileFieldsSchema.safeParse(ok).success).toBe(true);
    expect(profileFieldsSchema.safeParse({ ...ok, firstName: '' }).success).toBe(false);
    expect(profileFieldsSchema.safeParse({ ...ok, lastName: 'x'.repeat(81) }).success).toBe(false);
    expect(profileFieldsSchema.safeParse({ firstName: 'Mia' }).success).toBe(false);
  });

  test('updateMeRequestSchema stays partial with the same name rules', () => {
    expect(updateMeRequestSchema.safeParse({ firstName: 'Mia' }).success).toBe(true);
    expect(updateMeRequestSchema.safeParse({ lastName: '' }).success).toBe(false);
    expect(updateMeRequestSchema.safeParse({}).success).toBe(false);
  });
});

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

  test('token response requires a user id', () => {
    const ok = { accessToken: 't', accessTokenExpiresAt: '2030-01-01T00:00:00.000Z' };
    expect(tokenResponseSchema.safeParse(ok).success).toBe(false);
    expect(tokenResponseSchema.safeParse({ ...ok, userId: 'not-a-uuid' }).success).toBe(false);
  });

  test('token response requires an ISO datetime', () => {
    const ok = { userId, accessToken: 't', accessTokenExpiresAt: '2030-01-01T00:00:00.000Z' };
    expect(tokenResponseSchema.safeParse(ok).success).toBe(true);
    expect(tokenResponseSchema.safeParse({ ...ok, accessTokenExpiresAt: 'tomorrow' }).success).toBe(
      false,
    );
  });

  test('every response instant accepts a UTC offset as well as Z', () => {
    const ok = { userId, accessToken: 't', accessTokenExpiresAt: '2030-01-01T01:00:00+01:00' };
    expect(tokenResponseSchema.safeParse(ok).success).toBe(true);
    expect(instantSchema.safeParse('2030-01-01T00:00:00Z').success).toBe(true);
    expect(instantSchema.safeParse('2030-01-01T00:00:00+00:00').success).toBe(true);
    expect(instantSchema.safeParse('2030-01-01').success).toBe(false);
    expect(
      businessSchema.safeParse({
        id: userId,
        displayName: 'Cafe Mitte',
        legalName: 'Cafe Mitte GmbH',
        address: { street: 'Hauptstraße 1', postalCode: '10115', city: 'Berlin' },
        taxNumber: null,
        country: 'DE',
        status: 'active',
        createdAt: '2026-03-01T10:00:00+00:00',
      }).success,
    ).toBe(true);
  });
});

describe('login and two-factor schemas', () => {
  test('login accepts any existing password up to 128 characters', () => {
    const base = { email: 'a@example.com' };
    expect(loginRequestSchema.safeParse({ ...base, password: 'short' }).success).toBe(true);
    expect(loginRequestSchema.safeParse({ ...base, password: '' }).success).toBe(false);
    expect(loginRequestSchema.safeParse({ ...base, password: 'x'.repeat(129) }).success).toBe(
      false,
    );
  });

  test('2fa enable and disable require a 6 digit code', () => {
    const disable = { password: 'secret' };
    for (const code of ['12345', 'abcdef']) {
      expect(twoFactorEnableRequestSchema.safeParse({ ...disable, code }).success).toBe(false);
      expect(twoFactorDisableRequestSchema.safeParse({ ...disable, code }).success).toBe(false);
    }
    expect(twoFactorEnableRequestSchema.safeParse({ ...disable, code: '123456' }).success).toBe(
      true,
    );
    expect(twoFactorDisableRequestSchema.safeParse({ ...disable, code: '123456' }).success).toBe(
      true,
    );
  });

  test('2fa enable requires a non-empty password', () => {
    expect(twoFactorEnableRequestSchema.safeParse({ code: '123456' }).success).toBe(false);
    expect(twoFactorEnableRequestSchema.safeParse({ code: '123456', password: '' }).success).toBe(
      false,
    );
    expect(
      twoFactorEnableRequestSchema.safeParse({ code: '123456', password: 'secret' }).success,
    ).toBe(true);
  });

  test('2fa disable rejects an empty password when one is sent', () => {
    expect(twoFactorDisableRequestSchema.safeParse({ code: '123456', password: '' }).success).toBe(
      false,
    );
    expect(
      twoFactorDisableRequestSchema.safeParse({ code: '123456', password: 'secret' }).success,
    ).toBe(true);
  });
});

describe('exported types', () => {
  test('request types use input and response types use output', () => {
    expectTypeOf<LoginRequest['email']>().toEqualTypeOf<string>();
    expectTypeOf<RegisterRequest['locale']>().toEqualTypeOf<'de' | 'en'>();
    expectTypeOf<RefreshRequest['refreshToken']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<UpdateMeRequest['firstName']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<TokenResponse['accessToken']>().toEqualTypeOf<string>();
    expectTypeOf<TwoFactorSetupResponse['secret']>().toEqualTypeOf<string>();
    expectTypeOf<Me['emailVerified']>().toEqualTypeOf<boolean>();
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
