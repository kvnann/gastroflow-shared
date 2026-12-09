import createEslintConfig from '@kvnann/gastroflow-config/eslint';

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  ...createEslintConfig({ tsconfigRootDir: import.meta.dirname }),
];
