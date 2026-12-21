import {
  auditActions,
  creditKindSchema,
  errorCodes,
  payComponentSchema,
  payrollExportFormatSchema,
  payrollRunStatusSchema,
  payrollWarningCodeSchema,
  surchargeKindSchema,
} from '@kvnann/gastroflow-contracts';
import { describe, expect, test } from 'vitest';
import { namespaces, resources, supportedLocales } from '../src/index.js';

interface Tree {
  [key: string]: string | Tree;
}

function at(tree: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((node, key) => (node as Tree | undefined)?.[key], tree);
}

const newErrorCodes = [
  'PAYROLL_MONTH_NOT_LOCKED',
  'PAYROLL_RUN_NOT_DRAFT',
  'PAYROLL_RUN_NOT_FINAL',
  'PAYROLL_INPUTS_CHANGED',
  'PAYROLL_RULES_MISSING',
  'PAYROLL_DATEV_NOT_CONFIGURED',
  'PAYROLL_PERSONNEL_NUMBER_MISSING',
  'PAYROLL_WAGE_TYPE_MISSING',
  'PERSONNEL_NUMBER_TAKEN',
] as const;
const newAuditActions = [
  'surcharge_rules.replaced',
  'payroll_settings.updated',
  'payroll_personnel_numbers.updated',
  'payroll_run.calculated',
  'payroll_run.finalized',
  'payroll_export.created',
  'payroll_export.downloaded',
] as const;

describe('phase 5 texts', () => {
  test('the namespace is registered', () => {
    expect(namespaces).toContain('payroll');
  });

  test.each([
    ['status', payrollRunStatusSchema.options],
    ['components', payComponentSchema.options],
    ['surchargeKinds', surchargeKindSchema.options],
    ['credits', creditKindSchema.options],
    ['warnings', payrollWarningCodeSchema.options],
    ['formats', payrollExportFormatSchema.options],
    ['creditSource', ['shift', 'average']],
  ] as const)('every %s value has a text in both languages', (group, values) => {
    for (const locale of supportedLocales) {
      for (const value of values) {
        expect(
          at(resources[locale].payroll, `${group}.${value}`),
          `${locale}.${group}.${value}`,
        ).toBeTypeOf('string');
      }
    }
  });

  test('new error codes, audit actions and the nav entry resolve', () => {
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
      expect(resources[locale].nav.payrollSettings).toBeTypeOf('string');
    }
  });

  test('the DATEV notice never claims a certification', () => {
    for (const locale of supportedLocales) {
      const notice = resources[locale].payroll.datev.notice;
      expect(notice).toBeTypeOf('string');
      expect(notice).not.toMatch(/zertifiziert durch|certified by/i);
    }
    expect(resources.de.payroll.datev.notice).toContain('nicht von DATEV zertifiziert');
    expect(resources.en.payroll.datev.notice).toContain('not DATEV-certified');
  });

  test('agreed German wording', () => {
    expect(resources.de.payroll.status).toMatchObject({
      draft: 'Entwurf',
      finalized: 'abgeschlossen',
      exported: 'exportiert',
      superseded: 'ersetzt',
    });
    expect(resources.de.payroll.columns.taxFree).toBe('steuerfrei (Info)');
    expect(resources.de.payroll.datev).toMatchObject({
      consultantNumber: 'Beraternummer',
      clientNumber: 'Mandantennummer',
      wageType: 'Lohnart',
      personnelNumber: 'Personalnummer',
    });
  });
});
