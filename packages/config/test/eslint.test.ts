import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, test } from 'vitest';
import { createEslintConfig } from '../eslint.js';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

async function ruleIdsFor(fixture: string): Promise<(string | null)[]> {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: createEslintConfig({ tsconfigRootDir: fixturesDir }),
  });
  const [result] = await eslint.lintFiles([path.join(fixturesDir, fixture)]);
  return result?.messages.map((m) => m.ruleId) ?? [];
}

describe('createEslintConfig', () => {
  test('flags explicit any', async () => {
    expect(await ruleIdsFor('uses-any.ts')).toContain('@typescript-eslint/no-explicit-any');
  });

  test('flags floating promises', async () => {
    expect(await ruleIdsFor('floating-promise.ts')).toContain(
      '@typescript-eslint/no-floating-promises',
    );
  });

  test('flags a TODO comment without an issue reference', async () => {
    expect(await ruleIdsFor('todo-untagged.ts')).toContain('gastroflow/todo-format');
  });

  test('accepts a TODO comment with an issue reference', async () => {
    expect(await ruleIdsFor('todo-tagged.ts')).not.toContain('gastroflow/todo-format');
  });
});
