import { regions } from '@kvnann/gastroflow-contracts';
import { sections } from '@kvnann/gastroflow-domain';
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

  test('invitation email carries the required placeholders', () => {
    for (const locale of supportedLocales) {
      const { subject, body } = resources[locale].email.invitation;
      const all = `${subject} ${body}`;
      for (const name of ['inviterName', 'businessName', 'link']) {
        expect(all, `${locale}.${name}`).toContain(`{{${name}}}`);
      }
    }
  });
});
