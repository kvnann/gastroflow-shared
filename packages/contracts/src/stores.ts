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

const knownTimezones = new Set(Intl.supportedValuesOf('timeZone'));

const ianaTimezoneSchema = z
  .string()
  .refine((value) => knownTimezones.has(value), 'Unknown IANA timezone');

/** IANA timezone name known to the runtime; defaults to `Europe/Berlin`. */
export const timezoneSchema = ianaTimezoneSchema.default('Europe/Berlin');

const storeFields = {
  name: z.string().min(1).max(80),
  address: addressSchema,
  region: regionSchema,
  timezone: timezoneSchema,
  phone: z.string().min(1).max(40).nullable(),
};

export const storeStatusSchema = z.enum(['active', 'archived']);

/** A store (location) of a business. */
export const storeSchema = z.object({
  id: uuidSchema,
  businessId: uuidSchema,
  ...storeFields,
  status: storeStatusSchema,
});
export type Store = z.output<typeof storeSchema>;

/** Store fields without server-assigned id, business and status; `phone` may be omitted. */
export const createStoreRequestSchema = z.object({
  ...storeFields,
  phone: storeFields.phone.optional(),
});
export type CreateStoreRequest = z.input<typeof createStoreRequestSchema>;

/** Partial store update; an empty object is rejected so a request always changes something. */
export const updateStoreRequestSchema = z
  .object({ ...storeFields, timezone: ianaTimezoneSchema })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
export type UpdateStoreRequest = z.input<typeof updateStoreRequestSchema>;
