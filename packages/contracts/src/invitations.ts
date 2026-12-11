import { z } from 'zod';
import { storeRoleSchema } from './members.js';
import { profileFieldsSchema } from './me.js';
import { emailSchema, uuidSchema } from './primitives.js';

const invitationStoreSchema = z.object({ storeId: uuidSchema, role: storeRoleSchema });

export const invitationStatusSchema = z.enum(['pending', 'accepted', 'revoked', 'expired']);

/** An invitation to join the business, as listed to managers. */
export const invitationSchema = z.object({
  id: uuidSchema,
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  stores: z.array(invitationStoreSchema),
  status: invitationStatusSchema,
  expiresAt: z.iso.datetime({ offset: true }),
  invitedBy: z.object({ memberId: uuidSchema, name: z.string() }),
});
export type Invitation = z.output<typeof invitationSchema>;

export const createInvitationRequestSchema = z.object({
  email: emailSchema,
  ...profileFieldsSchema.shape,
  stores: z
    .array(invitationStoreSchema)
    .min(1)
    .refine(
      (stores) => new Set(stores.map((s) => s.storeId)).size === stores.length,
      'Stores must be unique',
    ),
});
export type CreateInvitationRequest = z.output<typeof createInvitationRequestSchema>;

/** What an invitee may see before signing in; the email is masked. */
export const invitationPreviewSchema = z.object({
  businessName: z.string(),
  inviterName: z.string(),
  emailMasked: z.string(),
  expired: z.boolean(),
});
export type InvitationPreview = z.output<typeof invitationPreviewSchema>;

/** Invitation token from the emailed link; bounded because `invitations.preview` is public. */
export const invitationTokenSchema = z.object({ token: z.string().min(1).max(512) });
