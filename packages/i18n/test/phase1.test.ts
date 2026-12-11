import {
  auditActions,
  businessStatusSchema,
  contractWarningSchema,
  employmentTypeSchema,
  invitationStatusSchema,
  memberStatusSchema,
  membershipRoleSchema,
  payTypeSchema,
  regions,
  storeStatusSchema,
} from '@kvnann/gastroflow-contracts';
import {
  grantRejections,
  permissionLevels,
  sections,
  staleGrantReasons,
} from '@kvnann/gastroflow-domain';
import { describe, expect, test } from 'vitest';
import { namespaces, resources, supportedLocales } from '../src/index.js';

const phase1 = [
  'business',
  'stores',
  'workers',
  'permissions',
  'contracts',
  'audit',
  'platform',
  'invitations',
] as const;

describe('phase 1 texts', () => {
  test('namespaces are registered', () => {
    expect(namespaces).toEqual(expect.arrayContaining([...phase1]));
  });

  test('every permission section has a name and description', () => {
    for (const locale of supportedLocales) {
      for (const id of sections) {
        const entry = (
          resources[locale].permissions.sections as Record<
            string,
            { name: string; description: string }
          >
        )[id];
        expect(entry?.name, `${locale}.${id}.name`).toBeTruthy();
        expect(entry?.description, `${locale}.${id}.description`).toBeTruthy();
      }
    }
  });

  test('every region has a translation', () => {
    for (const locale of supportedLocales) {
      for (const code of regions) {
        expect(
          (resources[locale].stores.regions as Record<string, string>)[code],
          `${locale}.${code}`,
        ).toBeTruthy();
      }
    }
    expect(resources.de.stores.regions['DE-BY']).toBe('Bayern');
    expect(resources.en.stores.regions['DE-BY']).toBe('Bavaria');
  });

  test('invitation email has the shape the mail renderer expects', () => {
    for (const locale of supportedLocales) {
      const mail = resources[locale].email.invitation;
      expect(Object.keys(mail).sort(), locale).toEqual(
        Object.keys(resources[locale].email.verify).sort(),
      );
      expect(mail.greeting, locale).toContain('{{firstName}}');
      for (const name of ['inviterName', 'businessName']) {
        expect(mail.subject, `${locale}.subject`).toContain(`{{${name}}}`);
        expect(mail.intro, `${locale}.intro`).toContain(`{{${name}}}`);
      }
      // The renderer shows the link as a button, so no text may carry it.
      expect(JSON.stringify(mail), locale).not.toContain('{{link}}');
    }
    expect(resources.en.email.invitation.expiry_other).toContain('days');
    expect(resources.de.email.invitation.expiry_other).toContain('Tage');
  });
});

const enums: [path: string, values: readonly string[]][] = [
  ['contracts.employmentTypes', employmentTypeSchema.options],
  ['contracts.payTypes', payTypeSchema.options],
  ['contracts.warnings', contractWarningSchema.options],
  ['invitations.status', invitationStatusSchema.options],
  ['workers.status', memberStatusSchema.options],
  ['workers.roles', membershipRoleSchema.options],
  ['stores.status', storeStatusSchema.options],
  ['business.status', businessStatusSchema.options],
  ['permissions.levels', permissionLevels],
  ['permissions.rejections', grantRejections],
  ['permissions.staleGrants.reasons', staleGrantReasons],
  ['audit.actions', auditActions],
];

function leaves(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    leaves(child, prefix ? `${prefix}.${key}` : key),
  );
}

function at(value: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (node, key) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[key]
          : undefined,
      value,
    );
}

describe('enum translations', () => {
  test.each(enums)('%s translates exactly the shared values', (path, values) => {
    for (const locale of supportedLocales) {
      const [ns = '', ...rest] = path.split('.');
      const node = at(resources[locale][ns as keyof (typeof resources)['de']], rest.join('.'));
      expect(leaves(node).sort(), `${locale}.${path}`).toEqual([...values].sort());
    }
  });

  test('audit actions resolve through the default key separator', () => {
    expect(at(resources.de.audit, 'actions.member.store_assigned')).toBeTypeOf('string');
    expect(at(resources.en.audit, 'actions.pay_override.set')).toBeTypeOf('string');
  });

  test('role labels live in one place only', () => {
    expect(resources.de.business).not.toHaveProperty('roles');
  });

  test('keys without a matching field are gone', () => {
    for (const locale of supportedLocales) {
      expect(resources[locale].platform.unsuspend).not.toHaveProperty('reason');
      expect(resources[locale].audit).not.toHaveProperty('system');
    }
  });
});

describe('screen texts for the web and mobile plans', () => {
  const keys = [
    'nav.stores',
    'nav.permissionReview',
    'business.onboarding.title',
    'business.onboarding.steps.business',
    'business.onboarding.steps.store',
    'business.onboarding.verifyEmail',
    'account.ownerTwoFactor.banner_other',
    'account.ownerTwoFactor.required',
    'account.clockCode',
    'account.pin.statusSet',
    'account.pin.statusNotSet',
    'account.pin.enter',
    'account.pin.confirm',
    'account.pin.mismatch',
    'stores.archivedNotice',
    'workers.noMatches',
    'workers.leave.title',
    'workers.leave.date',
    'workers.leave.warning',
    'workers.storeAssignments.title',
    'workers.owners.make',
    'workers.owners.remove',
    'permissions.staleGrants.revoke',
    'permissions.staleGrants.keep',
    'invitations.accept.switchAccount',
    'platform.businesses.columns.owners',
    'home.noBusiness.description',
    'home.manageOnWeb',
    'contracts.payOverride.none',
  ];
  test.each(keys)('%s exists in every language', (key) => {
    const [ns = '', ...rest] = key.split('.');
    for (const locale of supportedLocales) {
      const text = at(resources[locale][ns as keyof (typeof resources)['de']], rest.join('.'));
      expect(text, `${locale}.${key}`).toBeTypeOf('string');
    }
  });

  test('placeholders the screens fill in', () => {
    expect(resources.en.account.ownerTwoFactor.banner_other).toContain('{{count}} days left');
    expect(resources.de.account.clockCode).toContain('{{code}}');
    expect(resources.de.home.manageOnWeb).toContain('{{url}}');
    expect(resources.de.invitations.accept.wrongAccount).toContain('{{email}}');
    expect(resources.de.stores.archive.confirm).toContain('{{name}}');
  });
});
