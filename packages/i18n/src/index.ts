import deAccount from './locales/de/account.json' with { type: 'json' };
import deAuth from './locales/de/auth.json' with { type: 'json' };
import deCommon from './locales/de/common.json' with { type: 'json' };
import deEmail from './locales/de/email.json' with { type: 'json' };
import deErrors from './locales/de/errors.json' with { type: 'json' };
import deHome from './locales/de/home.json' with { type: 'json' };
import deNav from './locales/de/nav.json' with { type: 'json' };
import deBusiness from './locales/de/business.json' with { type: 'json' };
import deStores from './locales/de/stores.json' with { type: 'json' };
import deWorkers from './locales/de/workers.json' with { type: 'json' };
import dePermissions from './locales/de/permissions.json' with { type: 'json' };
import deContracts from './locales/de/contracts.json' with { type: 'json' };
import deAudit from './locales/de/audit.json' with { type: 'json' };
import dePlatform from './locales/de/platform.json' with { type: 'json' };
import deInvitations from './locales/de/invitations.json' with { type: 'json' };
import deShifts from './locales/de/shifts.json' with { type: 'json' };
import deScheduling from './locales/de/scheduling.json' with { type: 'json' };
import deNotifications from './locales/de/notifications.json' with { type: 'json' };
import deAvailability from './locales/de/availability.json' with { type: 'json' };
import deAbsences from './locales/de/absences.json' with { type: 'json' };
import deScheduler from './locales/de/scheduler.json' with { type: 'json' };
import deHolidays from './locales/de/holidays.json' with { type: 'json' };
import deTimeTracking from './locales/de/timeTracking.json' with { type: 'json' };
import deKiosk from './locales/de/kiosk.json' with { type: 'json' };
import dePayroll from './locales/de/payroll.json' with { type: 'json' };
import enAccount from './locales/en/account.json' with { type: 'json' };
import enAuth from './locales/en/auth.json' with { type: 'json' };
import enCommon from './locales/en/common.json' with { type: 'json' };
import enEmail from './locales/en/email.json' with { type: 'json' };
import enErrors from './locales/en/errors.json' with { type: 'json' };
import enHome from './locales/en/home.json' with { type: 'json' };
import enNav from './locales/en/nav.json' with { type: 'json' };
import enBusiness from './locales/en/business.json' with { type: 'json' };
import enStores from './locales/en/stores.json' with { type: 'json' };
import enWorkers from './locales/en/workers.json' with { type: 'json' };
import enPermissions from './locales/en/permissions.json' with { type: 'json' };
import enContracts from './locales/en/contracts.json' with { type: 'json' };
import enAudit from './locales/en/audit.json' with { type: 'json' };
import enPlatform from './locales/en/platform.json' with { type: 'json' };
import enInvitations from './locales/en/invitations.json' with { type: 'json' };
import enShifts from './locales/en/shifts.json' with { type: 'json' };
import enScheduling from './locales/en/scheduling.json' with { type: 'json' };
import enNotifications from './locales/en/notifications.json' with { type: 'json' };
import enAvailability from './locales/en/availability.json' with { type: 'json' };
import enAbsences from './locales/en/absences.json' with { type: 'json' };
import enScheduler from './locales/en/scheduler.json' with { type: 'json' };
import enHolidays from './locales/en/holidays.json' with { type: 'json' };
import enTimeTracking from './locales/en/timeTracking.json' with { type: 'json' };
import enKiosk from './locales/en/kiosk.json' with { type: 'json' };
import enPayroll from './locales/en/payroll.json' with { type: 'json' };

/** Languages the product is translated into. */
export const supportedLocales = ['de', 'en'] as const;
export type Locale = (typeof supportedLocales)[number];

/** Language used when nothing else matches. */
export const defaultLocale: Locale = 'de';

export const namespaces = [
  'common',
  'auth',
  'nav',
  'errors',
  'email',
  'account',
  'home',
  'business',
  'stores',
  'workers',
  'permissions',
  'contracts',
  'audit',
  'platform',
  'invitations',
  'shifts',
  'scheduling',
  'notifications',
  'availability',
  'absences',
  'scheduler',
  'holidays',
  'timeTracking',
  'kiosk',
  'payroll',
] as const;
export type Namespace = (typeof namespaces)[number];

/**
 * i18next-compatible resources (`{{var}}` interpolation, `_one`/`_other` plural keys), keyed by
 * locale and namespace. The literal JSON shapes are kept so keys can be accessed with types.
 */
export const resources = {
  de: {
    common: deCommon,
    auth: deAuth,
    nav: deNav,
    errors: deErrors,
    email: deEmail,
    account: deAccount,
    home: deHome,
    business: deBusiness,
    stores: deStores,
    workers: deWorkers,
    permissions: dePermissions,
    contracts: deContracts,
    audit: deAudit,
    platform: dePlatform,
    invitations: deInvitations,
    shifts: deShifts,
    scheduling: deScheduling,
    notifications: deNotifications,
    availability: deAvailability,
    absences: deAbsences,
    scheduler: deScheduler,
    holidays: deHolidays,
    timeTracking: deTimeTracking,
    kiosk: deKiosk,
    payroll: dePayroll,
  },
  en: {
    common: enCommon,
    auth: enAuth,
    nav: enNav,
    errors: enErrors,
    email: enEmail,
    account: enAccount,
    home: enHome,
    business: enBusiness,
    stores: enStores,
    workers: enWorkers,
    permissions: enPermissions,
    contracts: enContracts,
    audit: enAudit,
    platform: enPlatform,
    invitations: enInvitations,
    shifts: enShifts,
    scheduling: enScheduling,
    notifications: enNotifications,
    availability: enAvailability,
    absences: enAbsences,
    scheduler: enScheduler,
    holidays: enHolidays,
    timeTracking: enTimeTracking,
    kiosk: enKiosk,
    payroll: enPayroll,
  },
} satisfies Record<Locale, Record<Namespace, object>>;

const isSupported = (value: string): value is Locale =>
  (supportedLocales as readonly string[]).includes(value);

/**
 * Resolves a BCP-47 tag or an `Accept-Language` header value to a supported locale.
 *
 * Entries are tried by descending q-weight (ties keep header order); anything
 * unsupported or unparsable yields the default locale.
 */
export function resolveLocale(input: string | null | undefined): Locale {
  if (!input) return defaultLocale;
  const candidates = input
    .split(',')
    .map((entry, index) => {
      const [tag = '', ...params] = entry.split(';').map((part) => part.trim());
      const qParam = params.find((param) => param.toLowerCase().startsWith('q='));
      const q = qParam === undefined ? 1 : Number(qParam.slice(2));
      return { language: tag.toLowerCase().split('-')[0] ?? '', q: Number.isNaN(q) ? 1 : q, index };
    })
    .filter((candidate) => candidate.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  for (const { language } of candidates) {
    if (isSupported(language)) return language;
  }
  return defaultLocale;
}
