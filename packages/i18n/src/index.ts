import deAccount from './locales/de/account.json' with { type: 'json' };
import deAuth from './locales/de/auth.json' with { type: 'json' };
import deCommon from './locales/de/common.json' with { type: 'json' };
import deEmail from './locales/de/email.json' with { type: 'json' };
import deErrors from './locales/de/errors.json' with { type: 'json' };
import deHome from './locales/de/home.json' with { type: 'json' };
import deNav from './locales/de/nav.json' with { type: 'json' };
import enAccount from './locales/en/account.json' with { type: 'json' };
import enAuth from './locales/en/auth.json' with { type: 'json' };
import enCommon from './locales/en/common.json' with { type: 'json' };
import enEmail from './locales/en/email.json' with { type: 'json' };
import enErrors from './locales/en/errors.json' with { type: 'json' };
import enHome from './locales/en/home.json' with { type: 'json' };
import enNav from './locales/en/nav.json' with { type: 'json' };

/** Languages the product is translated into. */
export const supportedLocales = ['de', 'en'] as const;
export type Locale = (typeof supportedLocales)[number];

/** Language used when nothing else matches. */
export const defaultLocale: Locale = 'de';

export const namespaces = ['common', 'auth', 'nav', 'errors', 'email', 'account', 'home'] as const;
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
  },
  en: {
    common: enCommon,
    auth: enAuth,
    nav: enNav,
    errors: enErrors,
    email: enEmail,
    account: enAccount,
    home: enHome,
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
