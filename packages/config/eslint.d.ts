import type { Linter } from 'eslint';

export interface EslintConfigOptions {
  tsconfigRootDir: string;
  react?: boolean;
  reactNative?: boolean;
}

/** Builds the shared Gastroflow flat ESLint config. */
export function createEslintConfig(options: EslintConfigOptions): Linter.Config[];
export default createEslintConfig;
