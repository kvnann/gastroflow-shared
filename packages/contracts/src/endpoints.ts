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
import {
  businessSchema,
  createBusinessRequestSchema,
  updateBusinessRequestSchema,
} from './businesses.js';
import { defineEndpoint } from './endpoint.js';
import {
  createInvitationRequestSchema,
  invitationPreviewSchema,
  invitationSchema,
  invitationStatusSchema,
  invitationTokenSchema,
} from './invitations.js';
import {
  addOwnerRequestSchema,
  assignStoreRequestSchema,
  leaveMemberRequestSchema,
  memberListQuerySchema,
  memberSchema,
  setPinRequestSchema,
  updateMemberRequestSchema,
} from './members.js';
import { membershipSchema } from './memberships.js';
import { cursorPageSchema } from './pagination.js';
import {
  memberPermissionsSchema,
  myPermissionsSchema,
  putPermissionsRequestSchema,
  staleGrantListSchema,
} from './permissions.js';
import { isoDateSchema, uuidSchema } from './primitives.js';
import {
  contractSchema,
  createContractRequestSchema,
  payOverrideResultSchema,
  payOverrideSchema,
  putPayOverrideRequestSchema,
} from './employment.js';
import { auditEntrySchema, auditQuerySchema } from './audit.js';
import {
  platformBusinessListQuerySchema,
  platformBusinessSchema,
  suspendBusinessRequestSchema,
} from './platform.js';
import { createStoreRequestSchema, storeSchema, updateStoreRequestSchema } from './stores.js';
import {
  claimListQuerySchema,
  openShiftListSchema,
  openShiftsQuerySchema,
  rejectClaimRequestSchema,
  shiftClaimSchema,
} from './claims.js';
import {
  createShiftRequestSchema,
  deleteShiftQuerySchema,
  myShiftSchema,
  myShiftsQuerySchema,
  planViewQuerySchema,
  planViewSchema,
  publishPlansRequestSchema,
  publishPlansResponseSchema,
  publishPreviewSchema,
  shiftSchema,
  shiftWriteResultSchema,
  updateShiftRequestSchema,
} from './shifts.js';
import {
  markNotificationsReadRequestSchema,
  markNotificationsReadResponseSchema,
  notificationListQuerySchema,
  notificationPageSchema,
  notificationPreferencesSchema,
  registerPushTokenRequestSchema,
  unreadCountSchema,
  unregisterPushTokenRequestSchema,
} from './notifications.js';
import { meSchema, updateMeRequestSchema } from './me.js';
import {
  dateRangeQuerySchema,
  putSchedulingSettingsRequestSchema,
  putStaffingExceptionRequestSchema,
  replaceStaffingRequirementsRequestSchema,
  schedulingSettingsSchema,
  staffingExceptionSchema,
  staffingRequirementSchema,
} from './scheduling.js';

const empty = z.object({});
const businessParams = z.object({ businessId: uuidSchema });
const memberParams = z.object({ businessId: uuidSchema, memberId: uuidSchema });
const memberStoreParams = z.object({
  businessId: uuidSchema,
  memberId: uuidSchema,
  storeId: uuidSchema,
});
const invitationParams = z.object({ businessId: uuidSchema, invitationId: uuidSchema });
const platformBusinessParams = z.object({ businessId: uuidSchema });
const storeParams = z.object({ businessId: uuidSchema, storeId: uuidSchema });
const shiftParams = z.object({ businessId: uuidSchema, storeId: uuidSchema, shiftId: uuidSchema });
const planParams = z.object({ businessId: uuidSchema, storeId: uuidSchema, planId: uuidSchema });
const claimParams = z.object({ businessId: uuidSchema, storeId: uuidSchema, claimId: uuidSchema });
const staffingExceptionParams = z.object({
  businessId: uuidSchema,
  storeId: uuidSchema,
  date: isoDateSchema,
});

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
    memberships: defineEndpoint({
      method: 'GET',
      path: '/v1/me/memberships',
      auth: 'user',
      response: z.array(membershipSchema),
    }),
    setPin: defineEndpoint({
      method: 'PUT',
      path: '/v1/businesses/:businessId/me/pin',
      auth: 'user',
      params: businessParams,
      body: setPinRequestSchema,
      response: empty,
    }),
    shifts: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/me/shifts',
      auth: 'user',
      params: businessParams,
      query: myShiftsQuerySchema,
      response: z.array(myShiftSchema),
    }),
  },
  businesses: {
    create: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses',
      auth: 'user',
      body: createBusinessRequestSchema,
      response: businessSchema,
    }),
    get: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId',
      auth: 'user',
      params: businessParams,
      response: businessSchema,
    }),
    update: defineEndpoint({
      method: 'PATCH',
      path: '/v1/businesses/:businessId',
      auth: 'user',
      params: businessParams,
      body: updateBusinessRequestSchema,
      response: businessSchema,
    }),
  },
  stores: {
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores',
      auth: 'user',
      params: businessParams,
      response: z.array(storeSchema),
    }),
    create: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/stores',
      auth: 'user',
      params: businessParams,
      body: createStoreRequestSchema,
      response: storeSchema,
    }),
    get: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId',
      auth: 'user',
      params: storeParams,
      response: storeSchema,
    }),
    update: defineEndpoint({
      method: 'PATCH',
      path: '/v1/businesses/:businessId/stores/:storeId',
      auth: 'user',
      params: storeParams,
      body: updateStoreRequestSchema,
      response: storeSchema,
    }),
    archive: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/stores/:storeId/archive',
      auth: 'user',
      params: storeParams,
      response: storeSchema,
    }),
  },
  members: {
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/members',
      auth: 'user',
      params: businessParams,
      query: memberListQuerySchema,
      response: cursorPageSchema(memberSchema),
    }),
    get: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/members/:memberId',
      auth: 'user',
      params: memberParams,
      response: memberSchema,
    }),
    update: defineEndpoint({
      method: 'PATCH',
      path: '/v1/businesses/:businessId/members/:memberId',
      auth: 'user',
      params: memberParams,
      body: updateMemberRequestSchema,
      response: memberSchema,
    }),
    leave: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/members/:memberId/leave',
      auth: 'user',
      params: memberParams,
      body: leaveMemberRequestSchema,
      response: memberSchema,
    }),
    assignStore: defineEndpoint({
      method: 'PUT',
      path: '/v1/businesses/:businessId/members/:memberId/stores/:storeId',
      auth: 'user',
      params: memberStoreParams,
      body: assignStoreRequestSchema,
      response: memberSchema,
    }),
    unassignStore: defineEndpoint({
      method: 'DELETE',
      path: '/v1/businesses/:businessId/members/:memberId/stores/:storeId',
      auth: 'user',
      params: memberStoreParams,
      response: memberSchema,
    }),
  },
  owners: {
    add: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/owners',
      auth: 'user',
      params: businessParams,
      body: addOwnerRequestSchema,
      response: memberSchema,
    }),
    remove: defineEndpoint({
      method: 'DELETE',
      path: '/v1/businesses/:businessId/owners/:memberId',
      auth: 'user',
      params: memberParams,
      response: memberSchema,
    }),
  },
  invitations: {
    create: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/invitations',
      auth: 'user',
      params: businessParams,
      body: createInvitationRequestSchema,
      response: invitationSchema,
    }),
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/invitations',
      auth: 'user',
      params: businessParams,
      query: z.object({ status: invitationStatusSchema.optional() }),
      response: z.array(invitationSchema),
    }),
    revoke: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/invitations/:invitationId/revoke',
      auth: 'user',
      params: invitationParams,
      response: invitationSchema,
    }),
    resend: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/invitations/:invitationId/resend',
      auth: 'user',
      params: invitationParams,
      response: invitationSchema,
    }),
    preview: defineEndpoint({
      method: 'GET',
      path: '/v1/invitations/preview',
      auth: 'public',
      query: invitationTokenSchema,
      response: invitationPreviewSchema,
    }),
    accept: defineEndpoint({
      method: 'POST',
      path: '/v1/invitations/accept',
      auth: 'user',
      body: invitationTokenSchema,
      response: membershipSchema,
    }),
  },
  permissions: {
    getForMember: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/members/:memberId/permissions',
      auth: 'user',
      params: memberStoreParams,
      response: memberPermissionsSchema,
    }),
    putForMember: defineEndpoint({
      method: 'PUT',
      path: '/v1/businesses/:businessId/stores/:storeId/members/:memberId/permissions',
      auth: 'user',
      params: memberStoreParams,
      body: putPermissionsRequestSchema,
      response: memberPermissionsSchema,
    }),
    mine: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/my-permissions',
      auth: 'user',
      params: storeParams,
      response: myPermissionsSchema,
    }),
    review: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/permissions/review',
      auth: 'user',
      params: storeParams,
      response: staleGrantListSchema,
    }),
  },
  contracts: {
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/members/:memberId/contracts',
      auth: 'user',
      params: memberParams,
      response: z.array(contractSchema),
    }),
    create: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/members/:memberId/contracts',
      auth: 'user',
      params: memberParams,
      body: createContractRequestSchema,
      response: contractSchema,
    }),
  },
  payOverrides: {
    get: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/members/:memberId/stores/:storeId/pay-override',
      auth: 'user',
      params: memberStoreParams,
      response: payOverrideResultSchema,
    }),
    put: defineEndpoint({
      method: 'PUT',
      path: '/v1/businesses/:businessId/members/:memberId/stores/:storeId/pay-override',
      auth: 'user',
      params: memberStoreParams,
      body: putPayOverrideRequestSchema,
      response: payOverrideSchema,
    }),
  },
  schedulingSettings: {
    get: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/scheduling-settings',
      auth: 'user',
      params: storeParams,
      response: schedulingSettingsSchema,
    }),
    put: defineEndpoint({
      method: 'PUT',
      path: '/v1/businesses/:businessId/stores/:storeId/scheduling-settings',
      auth: 'user',
      params: storeParams,
      body: putSchedulingSettingsRequestSchema,
      response: schedulingSettingsSchema,
    }),
  },
  staffingRequirements: {
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/staffing-requirements',
      auth: 'user',
      params: storeParams,
      response: z.array(staffingRequirementSchema),
    }),
    replace: defineEndpoint({
      method: 'PUT',
      path: '/v1/businesses/:businessId/stores/:storeId/staffing-requirements',
      auth: 'user',
      params: storeParams,
      body: replaceStaffingRequirementsRequestSchema,
      response: z.array(staffingRequirementSchema),
    }),
  },
  staffingExceptions: {
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/staffing-exceptions',
      auth: 'user',
      params: storeParams,
      query: dateRangeQuerySchema(366),
      response: z.array(staffingExceptionSchema),
    }),
    put: defineEndpoint({
      method: 'PUT',
      path: '/v1/businesses/:businessId/stores/:storeId/staffing-exceptions/:date',
      auth: 'user',
      params: staffingExceptionParams,
      body: putStaffingExceptionRequestSchema,
      response: staffingExceptionSchema,
    }),
    remove: defineEndpoint({
      method: 'DELETE',
      path: '/v1/businesses/:businessId/stores/:storeId/staffing-exceptions/:date',
      auth: 'user',
      params: staffingExceptionParams,
      response: empty,
    }),
  },
  shifts: {
    range: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/shifts',
      auth: 'user',
      params: storeParams,
      query: planViewQuerySchema,
      response: planViewSchema,
    }),
    get: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/shifts/:shiftId',
      auth: 'user',
      params: shiftParams,
      response: shiftSchema,
    }),
    create: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/stores/:storeId/shifts',
      auth: 'user',
      params: storeParams,
      body: createShiftRequestSchema,
      response: shiftWriteResultSchema,
    }),
    update: defineEndpoint({
      method: 'PATCH',
      path: '/v1/businesses/:businessId/stores/:storeId/shifts/:shiftId',
      auth: 'user',
      params: shiftParams,
      body: updateShiftRequestSchema,
      response: shiftWriteResultSchema,
    }),
    remove: defineEndpoint({
      method: 'DELETE',
      path: '/v1/businesses/:businessId/stores/:storeId/shifts/:shiftId',
      auth: 'user',
      params: shiftParams,
      query: deleteShiftQuerySchema,
      response: empty,
    }),
  },
  shiftPlans: {
    publishPreview: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/shift-plans/:planId/publish-preview',
      auth: 'user',
      params: planParams,
      response: publishPreviewSchema,
    }),
    publish: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/stores/:storeId/shift-plans/publish',
      auth: 'user',
      params: storeParams,
      body: publishPlansRequestSchema,
      response: publishPlansResponseSchema,
    }),
  },
  openShifts: {
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/open-shifts',
      auth: 'user',
      params: storeParams,
      query: openShiftsQuerySchema,
      response: openShiftListSchema,
    }),
  },
  shiftClaims: {
    create: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/stores/:storeId/shifts/:shiftId/claims',
      auth: 'user',
      params: shiftParams,
      response: shiftClaimSchema,
    }),
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/stores/:storeId/shift-claims',
      auth: 'user',
      params: storeParams,
      query: claimListQuerySchema,
      response: z.array(shiftClaimSchema),
    }),
    approve: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/stores/:storeId/shift-claims/:claimId/approve',
      auth: 'user',
      params: claimParams,
      response: shiftClaimSchema,
    }),
    reject: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/stores/:storeId/shift-claims/:claimId/reject',
      auth: 'user',
      params: claimParams,
      body: rejectClaimRequestSchema,
      response: shiftClaimSchema,
    }),
    withdraw: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/stores/:storeId/shift-claims/:claimId/withdraw',
      auth: 'user',
      params: claimParams,
      response: shiftClaimSchema,
    }),
  },
  notifications: {
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/me/notifications',
      auth: 'user',
      params: businessParams,
      query: notificationListQuerySchema,
      response: notificationPageSchema,
    }),
    unreadCount: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/me/notifications/unread-count',
      auth: 'user',
      params: businessParams,
      response: unreadCountSchema,
    }),
    markRead: defineEndpoint({
      method: 'POST',
      path: '/v1/businesses/:businessId/me/notifications/read',
      auth: 'user',
      params: businessParams,
      body: markNotificationsReadRequestSchema,
      response: markNotificationsReadResponseSchema,
    }),
    getPreferences: defineEndpoint({
      method: 'GET',
      path: '/v1/me/notification-preferences',
      auth: 'user',
      response: notificationPreferencesSchema,
    }),
    putPreferences: defineEndpoint({
      method: 'PUT',
      path: '/v1/me/notification-preferences',
      auth: 'user',
      body: notificationPreferencesSchema,
      response: notificationPreferencesSchema,
    }),
  },
  pushTokens: {
    register: defineEndpoint({
      method: 'PUT',
      path: '/v1/me/push-tokens',
      auth: 'user',
      body: registerPushTokenRequestSchema,
      response: empty,
    }),
    unregister: defineEndpoint({
      method: 'POST',
      path: '/v1/me/push-tokens/unregister',
      auth: 'user',
      body: unregisterPushTokenRequestSchema,
      response: empty,
    }),
  },
  audit: {
    list: defineEndpoint({
      method: 'GET',
      path: '/v1/businesses/:businessId/audit',
      auth: 'user',
      params: businessParams,
      query: auditQuerySchema,
      response: cursorPageSchema(auditEntrySchema),
    }),
  },
  // The backend enforces the platform-admin role; the endpoint model has no separate auth kind.
  platform: {
    businesses: defineEndpoint({
      method: 'GET',
      path: '/v1/platform/businesses',
      auth: 'user',
      query: platformBusinessListQuerySchema,
      response: cursorPageSchema(platformBusinessSchema),
    }),
    suspend: defineEndpoint({
      method: 'POST',
      path: '/v1/platform/businesses/:businessId/suspend',
      auth: 'user',
      params: platformBusinessParams,
      body: suspendBusinessRequestSchema,
      response: platformBusinessSchema,
    }),
    unsuspend: defineEndpoint({
      method: 'POST',
      path: '/v1/platform/businesses/:businessId/unsuspend',
      auth: 'user',
      params: platformBusinessParams,
      response: platformBusinessSchema,
    }),
  },
};
