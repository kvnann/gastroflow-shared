import { z } from 'zod';
import { emailSchema, localeSchema, passwordSchema } from './primitives.js';

export const registerRequestSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  locale: localeSchema,
});

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  totpCode: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});

/** Refresh token is optional because web clients carry it in an HTTP-only cookie. */
export const tokenResponseSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
  refreshToken: z.string().optional(),
});

export const refreshRequestSchema = z.object({ refreshToken: z.string().optional() });

export const verifyEmailRequestSchema = z.object({ token: z.string() });

export const forgotPasswordRequestSchema = z.object({ email: emailSchema });

export const resetPasswordRequestSchema = z.object({
  token: z.string(),
  password: passwordSchema,
});

export const twoFactorSetupResponseSchema = z.object({
  otpauthUrl: z.string(),
  secret: z.string(),
});

export const twoFactorEnableRequestSchema = z.object({ code: z.string() });

export const twoFactorDisableRequestSchema = z.object({
  code: z.string(),
  password: z.string(),
});
