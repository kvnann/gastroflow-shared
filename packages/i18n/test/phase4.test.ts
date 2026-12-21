import {
  auditActions,
  clockStateSchema,
  errorCodes,
  kioskRejectCodes,
  liveStatuses,
  notificationTypes,
  unplannedStatusSchema,
} from '@kvnann/gastroflow-contracts';
import { timeFlags } from '@kvnann/gastroflow-domain';
import { describe, expect, test } from 'vitest';
import { namespaces, resources, supportedLocales } from '../src/index.js';

interface Tree {
  [key: string]: string | Tree;
}

function at(tree: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((node, key) => (node as Tree | undefined)?.[key], tree);
}

const newErrorCodes = [
  'KIOSK_PAIRING_INVALID',
  'KIOSK_DEVICE_REVOKED',
  'KIOSK_CREDENTIALS_INVALID',
  'KIOSK_LOCKED',
  'KIOSK_NOT_STORE_MEMBER',
  'MONTH_LOCKED',
  'TIME_ENTRY_OVERLAP',
  'UNPLANNED_NOT_PENDING',
] as const;
const newAuditActions = [
  'kiosk_device.pairing_started',
  'kiosk_device.paired',
  'kiosk_device.revoked',
  'time_correction.created',
  'unplanned_time.approved',
  'unplanned_time.rejected',
  'time_tracking_settings.updated',
] as const;

describe('phase 4 texts', () => {
  test('namespaces are registered', () => {
    expect(namespaces).toEqual(expect.arrayContaining(['timeTracking', 'kiosk']));
  });

  test.each([
    ['flags', timeFlags],
    ['state', clockStateSchema.options],
    ['liveStatus', liveStatuses],
    ['unplanned', unplannedStatusSchema.options],
    ['reject', kioskRejectCodes],
  ] as const)('every %s value has a text in both languages', (group, values) => {
    for (const locale of supportedLocales) {
      for (const value of values) {
        expect(
          at(resources[locale].timeTracking, `${group}.${value}`),
          `${locale}.${group}.${value}`,
        ).toBeTypeOf('string');
      }
    }
  });

  test('new error codes and audit actions resolve', () => {
    for (const locale of supportedLocales) {
      for (const code of newErrorCodes) {
        expect(errorCodes).toContain(code);
        expect(at(resources[locale].errors, code), `${locale}.${code}`).toBeTypeOf('string');
      }
      for (const action of newAuditActions) {
        expect(auditActions).toContain(action);
        expect(at(resources[locale].audit, `actions.${action}`), `${locale}.${action}`).toBeTypeOf(
          'string',
        );
      }
    }
  });

  test('the correction notification has title, body and a post-lock body', () => {
    expect(notificationTypes).toContain('time_correction.created');
    for (const locale of supportedLocales) {
      for (const key of ['title', 'body', 'body_postLock']) {
        expect(
          at(resources[locale].notifications, `types.time_correction.created.${key}`),
          `${locale}.${key}`,
        ).toBeTypeOf('string');
      }
    }
  });

  test('kiosk actions and the post-lock warning use the agreed wording', () => {
    expect(resources.de.kiosk.actions).toEqual({
      start: 'Arbeit beginnen',
      pause: 'Pause',
      resume: 'Weiter arbeiten',
      end: 'Feierabend',
    });
    expect(resources.de.timeTracking.correction.postLockWarning).toBe(
      'Dieser Monat ist abgeschlossen. Die Korrektur wird als nachträgliche Korrektur protokolliert.',
    );
    expect(resources.de.timeTracking.month.dueOn).toBe('schließt am {{date}}');
    expect(resources.de.timeTracking.devices.pairingCodeValid).toBe('gültig bis {{time}}');
  });

  test('dashboard, nav and plural keys exist', () => {
    for (const locale of supportedLocales) {
      expect(resources[locale].home.dashboard).toHaveProperty('clockedIn_one');
      expect(resources[locale].home.dashboard).toHaveProperty('clockedIn_other');
      expect(resources[locale].kiosk.offline).toHaveProperty('banner_one');
      expect(resources[locale].kiosk.offline).toHaveProperty('banner_other');
      expect(resources[locale].nav).toHaveProperty('timeTracking');
    }
  });
});
