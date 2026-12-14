import { z } from 'zod';
import { localeSchema, uuidSchema } from './primitives.js';

export const meSchema = z.object({
  id: uuidSchema,
  // A plain string: one stored address the strict email check refuses must not fail the response.
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  locale: localeSchema,
  emailVerified: z.boolean(),
  twoFactorEnabled: z.boolean(),
  isPlatformAdmin: z.boolean(),
});
export type Me = z.output<typeof meSchema>;

/** Name fields shared by every form that edits a person's profile. */
export const profileFieldsSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
});

/** Partial profile update; an empty object is rejected so a request always changes something. */
export const updateMeRequestSchema = z
  .object({
    ...profileFieldsSchema.shape,
    locale: localeSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');

export type UpdateMeRequest = z.input<typeof updateMeRequestSchema>;
