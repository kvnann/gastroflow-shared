import { z } from 'zod';
import {
  forgotPasswordRequestSchema,
  loginRequestSchema,
  refreshRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  tokenResponseSchema,
  twoFactorDisableRequestSchema,
  twoFactorEnableRequestSchema,
  twoFactorSetupResponseSchema,
  verifyEmailRequestSchema,
} from './auth.js';
import { defineEndpoint } from './endpoint.js';
import { meSchema, updateMeRequestSchema } from './me.js';

const empty = z.object({});

/** All HTTP endpoints of the Gastroflow API, grouped by area. */
export const endpoints = {
  auth: {
    register: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/register',
      auth: 'public',
      body: registerRequestSchema,
      response: tokenResponseSchema,
    }),
    login: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/login',
      auth: 'public',
      body: loginRequestSchema,
      response: tokenResponseSchema,
    }),
    refresh: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/refresh',
      auth: 'public',
      body: refreshRequestSchema,
      response: tokenResponseSchema,
    }),
    logout: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/logout',
      auth: 'public',
      body: refreshRequestSchema,
      response: empty,
    }),
    verifyEmail: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/verify-email',
      auth: 'public',
      body: verifyEmailRequestSchema,
      response: empty,
    }),
    resendVerification: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/resend-verification',
      auth: 'user',
      response: empty,
    }),
    forgotPassword: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/password/forgot',
      auth: 'public',
      body: forgotPasswordRequestSchema,
      response: empty,
    }),
    resetPassword: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/password/reset',
      auth: 'public',
      body: resetPasswordRequestSchema,
      response: empty,
    }),
    twoFactorSetup: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/2fa/setup',
      auth: 'user',
      response: twoFactorSetupResponseSchema,
    }),
    twoFactorEnable: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/2fa/enable',
      auth: 'user',
      body: twoFactorEnableRequestSchema,
      response: empty,
    }),
    twoFactorDisable: defineEndpoint({
      method: 'POST',
      path: '/v1/auth/2fa/disable',
      auth: 'user',
      body: twoFactorDisableRequestSchema,
      response: empty,
    }),
  },
  me: {
    get: defineEndpoint({ method: 'GET', path: '/v1/me', auth: 'user', response: meSchema }),
    update: defineEndpoint({
      method: 'PATCH',
      path: '/v1/me',
      auth: 'user',
      body: updateMeRequestSchema,
      response: meSchema,
    }),
  },
};
