import { z } from 'zod';
import { profileFieldsSchema } from './me.js';
import {
  emailSchema,
  instantSchema,
  localeSchema,
  passwordSchema,
  uuidSchema,
} from './primitives.js';

export const registerRequestSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  ...profileFieldsSchema.shape,
  locale: localeSchema,
});

/** Six-digit authenticator code. */
export const totpCodeSchema = z.string().regex(/^\d{6}$/);

/** Login does not apply the registration password policy so accounts created under an older policy can still sign in. */
export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
  totpCode: totpCodeSchema.optional(),
});

/**
 * Refresh token is optional because web clients carry it in an HTTP-only cookie. `userId`
 * lets clients bind refreshed tokens to a user without decoding the access token.
 */
export const tokenResponseSchema = z.object({
  userId: uuidSchema,
  accessToken: z.string(),
  accessTokenExpiresAt: instantSchema,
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

const twoFactorConfirmationSchema = z.object({
  code: totpCodeSchema,
  password: z.string().min(1),
});

export const twoFactorEnableRequestSchema = twoFactorConfirmationSchema;

export const twoFactorDisableRequestSchema = twoFactorConfirmationSchema;

export type RegisterRequest = z.input<typeof registerRequestSchema>;
export type LoginRequest = z.input<typeof loginRequestSchema>;
export type TokenResponse = z.output<typeof tokenResponseSchema>;
export type RefreshRequest = z.input<typeof refreshRequestSchema>;
export type VerifyEmailRequest = z.input<typeof verifyEmailRequestSchema>;
export type ForgotPasswordRequest = z.input<typeof forgotPasswordRequestSchema>;
export type ResetPasswordRequest = z.input<typeof resetPasswordRequestSchema>;
export type TwoFactorSetupResponse = z.output<typeof twoFactorSetupResponseSchema>;
export type TwoFactorEnableRequest = z.input<typeof twoFactorEnableRequestSchema>;
export type TwoFactorDisableRequest = z.input<typeof twoFactorDisableRequestSchema>;
