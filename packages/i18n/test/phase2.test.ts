import {
  auditActions,
  claimStatusSchema,
  errorCodes,
  notificationTypes,
} from '@kvnann/gastroflow-contracts';
import { laborRuleCodes } from '@kvnann/gastroflow-domain';
import { describe, expect, test } from 'vitest';
import { namespaces, resources, supportedLocales } from '../src/index.js';

function flatten(value: unknown, prefix = ''): Record<string, string> {
  if (typeof value === 'string') return { [prefix]: value };
  if (typeof value !== 'object' || value === null) throw new Error(`Unexpected value at ${prefix}`);
  return Object.entries(value).reduce<Record<string, string>>(
    (acc, [key, child]) => ({ ...acc, ...flatten(child, prefix ? `${prefix}.${key}` : key) }),
    {},
  );
}

const phase2 = ['shifts', 'scheduling', 'notifications'] as const;
const weekdays = ['1', '2', '3', '4', '5', '6', '7'] as const;

describe('phase 2 texts', () => {
  test('namespaces are registered', () => {
    expect(namespaces).toEqual(expect.arrayContaining([...phase2]));
  });

  test('every labor rule has a violation text', () => {
    for (const locale of supportedLocales) {
      const flat = flatten(resources[locale].shifts.violations);
      for (const code of laborRuleCodes) {
        expect(flat[code], `${locale}.${code}`).toBeTruthy();
      }
    }
  });

  test('every notification type has a title and body', () => {
    for (const locale of supportedLocales) {
      const flat = flatten(resources[locale].notifications.types);
      for (const type of notificationTypes) {
        const keys = Object.keys(flat).filter((key) => key.startsWith(`${type}.`));
        expect(
          keys.some((key) => key.startsWith(`${type}.title`)),
          `${locale}.${type}`,
        ).toBe(true);
        expect(
          keys.some((key) => key.startsWith(`${type}.body`)),
          `${locale}.${type}`,
        ).toBe(true);
      }
    }
  });

  test('every claim status has a label', () => {
    for (const locale of supportedLocales) {
      const status: Record<string, string> = resources[locale].shifts.claims.status;
      for (const option of claimStatusSchema.options) {
        expect(status[option], `${locale}.${option}`).toBeTruthy();
      }
    }
  });

  test('weekday names exist', () => {
    for (const locale of supportedLocales) {
      const { weekdays: long, weekdaysShort } = resources[locale].scheduling;
      for (const day of weekdays) {
        expect((long as Record<string, string>)[day], `${locale}.${day}`).toBeTruthy();
        expect((weekdaysShort as Record<string, string>)[day], `${locale}.${day}`).toBeTruthy();
      }
    }
    expect(resources.de.scheduling.weekdays['1']).toBe('Montag');
    expect(resources.en.scheduling.weekdaysShort['7']).toBe('Sun');
  });

  test('error codes and audit actions resolve in every language', () => {
    for (const locale of supportedLocales) {
      for (const code of errorCodes) {
        expect(resources[locale].errors, `${locale}.${code}`).toHaveProperty(code);
      }
      const actions = flatten(resources[locale].audit.actions);
      for (const action of auditActions) {
        expect(actions[action], `${locale}.${action}`).toBeTruthy();
      }
    }
  });

  test('plural notification texts carry a count', () => {
    expect(resources.de.notifications.types.shift_plan.published.body_one).toContain('{{count}}');
    expect(resources.en.notifications.types.shift_plan.published.body_other).toContain('{{count}}');
  });

  test('navigation, dashboard and mail texts exist', () => {
    expect(resources.de.nav.storeSettings).toBe('Standorteinstellungen');
    for (const locale of supportedLocales) {
      expect(resources[locale].nav.shifts).toBeTruthy();
      expect(resources[locale].nav.claims).toBeTruthy();
      const mail = resources[locale].email.planPublished;
      expect(mail.subject).toContain('{{storeName}}');
      expect(mail.body).toContain('{{weeks}}');
      expect(mail.body).toContain('{{link}}');
    }
  });

  test('shift texts cover the changed and rejected variants', () => {
    for (const locale of supportedLocales) {
      const { shift, shift_claim: claim } = resources[locale].notifications.types;
      expect(shift.changed.body, locale).toContain('{{previousDate}}');
      expect(shift.changed.body, locale).toContain('{{previousTime}}');
      expect(shift.changed.body_noPrevious, locale).not.toContain('previous');
      expect(claim.rejected.body_taken, locale).not.toContain('{{reason}}');
      expect(claim.rejected.body_manager, locale).not.toContain('{{reason}}');
      expect(claim.rejected.body_managerWithReason, locale).toContain('{{reason}}');
    }
  });

  test('the editor has a version conflict text', () => {
    for (const locale of supportedLocales) {
      expect(resources[locale].shifts.editor.conflict, locale).toBeTruthy();
    }
  });
});
