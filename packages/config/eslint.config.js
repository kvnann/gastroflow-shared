import { createEslintConfig } from './eslint.js';

export default [
  { ignores: ['test/fixtures/**', 'node_modules/**'] },
  ...createEslintConfig({ tsconfigRootDir: import.meta.dirname }),
];
