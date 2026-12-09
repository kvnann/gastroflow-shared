import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import { todoFormat } from './rules/todo-format.js';

const gastroflowPlugin = { rules: { 'todo-format': todoFormat } };

/**
 * Builds the shared Gastroflow flat ESLint config.
 *
 * @param {{ tsconfigRootDir: string; react?: boolean; reactNative?: boolean }} options
 * @returns {import('eslint').Linter.Config[]}
 */
export function createEslintConfig({ tsconfigRootDir, react = false, reactNative = false }) {
  return [
    js.configs.recommended,
    ...tseslint.configs.strictTypeChecked,
    ...tseslint.configs.stylisticTypeChecked,
    {
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir },
      },
    },
    {
      plugins: { gastroflow: gastroflowPlugin },
      rules: {
        'no-console': 'error',
        '@typescript-eslint/consistent-type-imports': 'error',
        'gastroflow/todo-format': 'error',
      },
    },
    ...(react || reactNative ? [reactHooks.configs.flat.recommended] : []),
    prettier,
  ];
}

export default createEslintConfig;
