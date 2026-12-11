import { z } from 'zod';
import { uuidSchema } from './primitives.js';

/** German postal address. */
export const addressSchema = z.object({
  street: z.string().min(1).max(120),
  postalCode: z.string().regex(/^\d{5}$/),
  city: z.string().min(1).max(80),
});
export type Address = z.output<typeof addressSchema>;

/** The 16 German states as ISO 3166-2 codes; they select public-holiday calendars. */
export const regions = [
  'DE-BW',
  'DE-BY',
  'DE-BE',
  'DE-BB',
  'DE-HB',
  'DE-HH',
  'DE-HE',
  'DE-MV',
  'DE-NI',
  'DE-NW',
  'DE-RP',
  'DE-SL',
  'DE-SN',
  'DE-ST',
  'DE-SH',
  'DE-TH',
] as const;
export const regionSchema = z.enum(regions);
export type Region = z.output<typeof regionSchema>;

const timezoneShape = /^(UTC|[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){1,2})$/;

/**
 * Shape-only check of an IANA zone name. Responses use it because the set of known zones
 * differs between runtimes (ICU versions, Hermes), so a stored zone must not fail parsing on a client.
 */
const timezoneFormatSchema = z.string().regex(timezoneShape);

/** Accepts aliases such as `UTC` and `Europe/Kiev`, unlike the runtime's canonical zone list. */
function isKnownToRuntime(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const ianaTimezoneSchema = timezoneFormatSchema.refine(isKnownToRuntime, 'Unknown IANA timezone');

/** IANA time zone of a request, checked against the runtime when parsing; defaults to `Europe/Berlin`. */
export const timezoneSchema = ianaTimezoneSchema.default('Europe/Berlin');

const storeFields = {
  name: z.string().min(1).max(80),
  address: addressSchema,
  region: regionSchema,
  phone: z.string().min(1).max(40).nullable(),
};

/** Lifecycle state of a store. */
export const storeStatusSchema = z.enum(['active', 'archived']);

/** A store (location) of a business. */
export const storeSchema = z.object({
  id: uuidSchema,
  businessId: uuidSchema,
  ...storeFields,
  timezone: timezoneFormatSchema,
  status: storeStatusSchema,
});
export type Store = z.output<typeof storeSchema>;

/** Store fields without server-assigned id, business and status; `phone` may be omitted. */
export const createStoreRequestSchema = z.object({
  ...storeFields,
  timezone: timezoneSchema,
  phone: storeFields.phone.optional(),
});
export type CreateStoreRequest = z.input<typeof createStoreRequestSchema>;

/** Partial store update; an empty object is rejected so a request always changes something. */
export const updateStoreRequestSchema = z
  .object({ ...storeFields, timezone: ianaTimezoneSchema })
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'At least one field is required',
  );
export type UpdateStoreRequest = z.input<typeof updateStoreRequestSchema>;
