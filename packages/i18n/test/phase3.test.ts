import {
  absenceSourceSchema,
  absenceStatusSchema,
  absenceTypeSchema,
  absenceWarningSchema,
  auditActions,
  availabilityRequestStatusSchema,
  errorCodes,
  notificationTypes,
  scheduleProgressPhaseSchema,
  scheduleRunErrorCodeSchema,
  scheduleRunStatusSchema,
} from '@kvnann/gastroflow-contracts';
import { publicHolidayKeys } from '@kvnann/gastroflow-domain';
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

const phase3 = ['availability', 'absences', 'scheduler', 'holidays'] as const;
const newErrorCodes = [
  'AVAILABILITY_REQUEST_CLOSED',
  'AVAILABILITY_REQUEST_OPEN',
  'AVAILABILITY_PERIOD_OVERLAP',
  'ABSENCE_OVERLAP',
  'ABSENCE_NOT_PENDING',
  'ABSENCE_EMPTY',
  'VACATION_BALANCE_EXCEEDED',
  'MEMBER_ABSENT',
  'SCHEDULE_RUN_ACTIVE',
  'PLAN_ALREADY_PUBLISHED',
  'SCHEDULER_UNAVAILABLE',
] as const;

describe('phase 3 texts', () => {
  test('namespaces are registered', () => {
    expect(namespaces).toEqual(expect.arrayContaining([...phase3]));
  });

  test('every public holiday has a name', () => {
    expect(publicHolidayKeys).toHaveLength(19);
    for (const locale of supportedLocales) {
      const holidays: Record<string, string> = resources[locale].holidays;
      for (const key of publicHolidayKeys) {
        expect(holidays[key], `${locale}.${key}`).toBeTruthy();
      }
    }
    expect(resources.de.holidays.repentance_day).toBe('Buß- und Bettag');
  });

  test('every absence type, status, source and warning has a label', () => {
    for (const locale of supportedLocales) {
      const { type, status, source, warnings } = resources[locale].absences as unknown as Record<
        string,
        Record<string, string>
      >;
      for (const option of absenceTypeSchema.options) {
        expect(type?.[option], `${locale}.type.${option}`).toBeTruthy();
      }
      for (const option of absenceStatusSchema.options) {
        expect(status?.[option], `${locale}.status.${option}`).toBeTruthy();
      }
      for (const option of absenceSourceSchema.options) {
        expect(source?.[option], `${locale}.source.${option}`).toBeTruthy();
      }
      for (const option of absenceWarningSchema.options) {
        expect(warnings?.[option], `${locale}.warnings.${option}`).toBeTruthy();
      }
      expect(resources[locale].absences.type.hidden, locale).toBeTruthy();
    }
    expect(resources.de.absences.type.hidden).toBe('Abwesend');
  });

  test('availability request status has a label', () => {
    for (const locale of supportedLocales) {
      const status: Record<string, string> = resources[locale].availability.status;
      for (const option of availabilityRequestStatusSchema.options) {
        expect(status[option], `${locale}.${option}`).toBeTruthy();
      }
    }
  });

  test('every schedule run status, error code and progress phase has a text', () => {
    for (const locale of supportedLocales) {
      const { status, errors, phases } = resources[locale].scheduler as unknown as Record<
        string,
        Record<string, string>
      >;
      for (const option of scheduleRunStatusSchema.options) {
        expect(status?.[option], `${locale}.status.${option}`).toBeTruthy();
      }
      for (const option of scheduleRunErrorCodeSchema.options) {
        expect(errors?.[option], `${locale}.errors.${option}`).toBeTruthy();
      }
      for (const option of scheduleProgressPhaseSchema.options) {
        expect(phases?.[option], `${locale}.phases.${option}`).toBeTruthy();
      }
    }
  });

  test('every notification type, new error code and audit action resolves', () => {
    for (const locale of supportedLocales) {
      const types = flatten(resources[locale].notifications.types);
      for (const type of notificationTypes) {
        expect(types[`${type}.title`], `${locale}.${type}.title`).toBeTruthy();
        expect(
          Object.keys(types).some((key) => key.startsWith(`${type}.body`)),
          `${locale}.${type}.body`,
        ).toBe(true);
      }
      for (const code of newErrorCodes) {
        expect(errorCodes).toContain(code);
        expect(resources[locale].errors, `${locale}.${code}`).toHaveProperty(code);
      }
      const actions = flatten(resources[locale].audit.actions);
      for (const action of auditActions) {
        expect(actions[action], `${locale}.${action}`).toBeTruthy();
      }
    }
  });

  test('mail, navigation, dashboard and contract texts exist', () => {
    for (const locale of supportedLocales) {
      const { email, nav, home, contracts, shifts } = resources[locale];
      for (const flow of [email.availabilityRequested, email.availabilityReminder]) {
        expect(flow.subject, locale).toContain('{{storeName}}');
        expect(flow.body, locale).toContain('{{deadline}}');
        expect(flow.body, locale).toContain('{{link}}');
      }
      expect(nav.availability, locale).toBeTruthy();
      expect(nav.absences, locale).toBeTruthy();
      expect(home.dashboard.pendingAbsences, locale).toBeTruthy();
      expect(home.dashboard.openAvailabilityRequest, locale).toBeTruthy();
      expect(Object.keys(contracts.workingWeekdays), locale).not.toHaveLength(0);
      expect(shifts.violations.OVERLAP_store, locale).toContain('{{storeName}}');
    }
  });
});
