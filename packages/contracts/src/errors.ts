import { grantRejections, sections } from '@kvnann/gastroflow-domain';
import { z } from 'zod';
import { droppingUnknown } from './forward-compatible.js';
import { grantRejectionSchema, sectionSchema } from './permissions.js';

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
  'ALREADY_MEMBER',
  'INVITATION_PENDING',
  'STORE_ARCHIVED',
] as const;
export type ErrorCode = (typeof errorCodes)[number];

const knownErrorCodes: readonly string[] = errorCodes;

/**
 * Error envelope returned by every failing API response. A code this client does not know yet is
 * read as `INTERNAL` (the HTTP status is kept by the client), so a newer server never turns a
 * translated error into an unreadable response on an older app build.
 */
export const apiErrorSchema = z.object({
  code: z.preprocess(
    (code) => (typeof code === 'string' && !knownErrorCodes.includes(code) ? 'INTERNAL' : code),
    z.enum(errorCodes),
  ),
  message: z.string(),
  details: z.unknown().optional(),
  requestId: z.string().optional(),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

/**
 * `details` of `GRANT_NOT_ALLOWED`: one entry per refused section. Entries naming a section or
 * reason this client does not know are dropped.
 */
export const grantNotAllowedDetailsSchema = droppingUnknown(
  z.array(z.object({ section: sectionSchema, reason: grantRejectionSchema })),
  { section: sections, reason: grantRejections },
);
export type GrantNotAllowedDetails = z.output<typeof grantNotAllowedDetailsSchema>;

/** `details` of `VACATION_BELOW_MINIMUM`: the statutory minimum in days per year. */
export const vacationBelowMinimumDetailsSchema = z.object({ minimum: z.number().nonnegative() });
export type VacationBelowMinimumDetails = z.output<typeof vacationBelowMinimumDetailsSchema>;
