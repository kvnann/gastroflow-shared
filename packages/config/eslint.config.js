import tseslint from 'typescript-eslint';
import { createEslintConfig } from './eslint.js';

export default [
  { ignores: ['test/fixtures/**', 'node_modules/**', '*.d.ts'] },
  ...createEslintConfig({ tsconfigRootDir: import.meta.dirname }),
  // TypeScript resolves eslint.js and prettier.js to their sibling .d.ts, so they are not in the project.
  {
    files: ['eslint.js', 'prettier.js'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: { parserOptions: { projectService: false } },
  },
];
