import { z } from 'zod';

/** Machine-readable error codes returned by the API and produced by clients. */
export const errorCodes = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'TOTP_REQUIRED',
  'TOTP_INVALID',
  'OWNER_2FA_REQUIRED',
  'EMAIL_NOT_VERIFIED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'EMAIL_TAKEN',
  'RATE_LIMITED',
  'TOKEN_INVALID',
  'TOKEN_EXPIRED',
  'BUSINESS_SUSPENDED',
  'INTERNAL',
  'NETWORK_ERROR',
  'INVALID_RESPONSE',
  'LAST_OWNER',
  'INVITATION_EMAIL_MISMATCH',
  'GRANT_NOT_ALLOWED',
  'PIN_TOO_SIMPLE',
  'CONTRACT_OVERLAP',
  'VACATION_BELOW_MINIMUM',
] as const;
export type ErrorCode = (typeof errorCodes)[number];

/** Error envelope returned by every failing API response. */
export const apiErrorSchema = z.object({
  code: z.enum(errorCodes),
  message: z.string(),
  details: z.unknown().optional(),
  requestId: z.string().optional(),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;
