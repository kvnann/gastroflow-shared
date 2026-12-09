import createEslintConfig from '@kvnann/gastroflow-config/eslint';

// The JSDoc return type of the shared preset resolves through its own package and is not seen as typed here.
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  ...createEslintConfig({ tsconfigRootDir: import.meta.dirname }),
];
