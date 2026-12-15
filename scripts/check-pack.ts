import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export interface PackedManifest {
  exports?: Record<string, unknown>;
  main?: string;
  module?: string;
  types?: string;
  peerDependencies?: Record<string, string>;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  [key: string]: unknown;
}

const withPackedTarball = <T>(dir: string, read: (tarball: string) => T): T => {
  const out = mkdtempSync(join(tmpdir(), 'gastroflow-pack-'));
  try {
    execFileSync('pnpm', ['pack', '--pack-destination', out], {
      cwd: resolve(dir),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const tarball = execFileSync('ls', [out], { encoding: 'utf8' }).trim();
    return read(join(out, tarball));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
};

/** Lists the files of the tarball `pnpm pack` produces for a package, relative to the package root. */
export const packFileList = (dir: string): string[] =>
  withPackedTarball(dir, (tarball) =>
    execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8' })
      .split('\n')
      .filter((line) => line !== '' && !line.endsWith('/'))
      .map((line) => line.replace(/^package\//, '')),
  );

/** Reads the package.json exactly as it is published, after `publishConfig` overrides are applied. */
export const packManifest = (dir: string): PackedManifest =>
  withPackedTarball(
    dir,
    (tarball) =>
      JSON.parse(
        execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' }),
      ) as PackedManifest,
  );

/** Reads one file of the tarball `pnpm pack` produces, path relative to the package root. */
export const packFileText = (dir: string, path: string): string =>
  withPackedTarball(dir, (tarball) =>
    execFileSync('tar', ['-xzOf', tarball, `package/${path}`], { encoding: 'utf8' }),
  );

export const readText = (path: string): string => readFileSync(path, 'utf8');
