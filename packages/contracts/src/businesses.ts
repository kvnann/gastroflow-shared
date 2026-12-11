import { z } from 'zod';
import { createStoreRequestSchema, addressSchema } from './stores.js';
import { instantSchema, uuidSchema } from './primitives.js';

/** Whether a business may use the platform. */
export const businessStatusSchema = z.enum(['active', 'suspended']);

const businessFields = {
  displayName: z.string().min(1).max(120),
  legalName: z.string().min(1).max(160),
  address: addressSchema,
  taxNumber: z.string().min(1).max(40).nullable(),
};

/** A tenant: the legal entity that owns stores and members. */
export const businessSchema = z.object({
  id: uuidSchema,
  ...businessFields,
  country: z.literal('DE'),
  status: businessStatusSchema,
  createdAt: instantSchema,
});
export type Business = z.output<typeof businessSchema>;

/** Creates a business together with its first store. */
export const createBusinessRequestSchema = z.object({
  ...businessFields,
  taxNumber: businessFields.taxNumber.optional(),
  store: createStoreRequestSchema,
});
export type CreateBusinessRequest = z.input<typeof createBusinessRequestSchema>;

/** Partial business update; an empty object is rejected so a request always changes something. */
export const updateBusinessRequestSchema = z
  .object(businessFields)
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    'At least one field is required',
  );
export type UpdateBusinessRequest = z.input<typeof updateBusinessRequestSchema>;
