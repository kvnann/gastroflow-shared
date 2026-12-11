import { z } from 'zod';

/** RFC 4122 UUID of any version. */
export const uuidSchema = z.uuid();

/** Calendar date as `YYYY-MM-DD`; stays a string, impossible dates are rejected. */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number) as [number, number, number];
    const date = new Date(Date.UTC(year, month - 1, day));
    // Date.UTC rolls overflowed days (e.g. Feb 30) into the next month, so a round trip exposes them.
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, 'Invalid calendar date');

/** Instant as an ISO 8601 date-time with `Z` or a numeric UTC offset, as the API sends it. */
export const instantSchema = z.iso.datetime({ offset: true });

/** Wall-clock time as `HH:mm`, `00:00` to `23:59`. */
export const localTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** Email address, trimmed and lower-cased before validation; at most 254 characters. */
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** Password of 10 to 128 characters. */
export const passwordSchema = z.string().min(10).max(128);

/** Supported UI locales. */
export const localeSchema = z.enum(['de', 'en']);
export type Locale = z.infer<typeof localeSchema>;

/** Monetary amount in cents as a non-negative safe integer. */
export const moneyCentsSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
