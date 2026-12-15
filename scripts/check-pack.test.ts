import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { packFileList, packFileText, packManifest } from './check-pack.ts';

const root = resolve(import.meta.dirname, '..');
const pkgDir = (pkg: string): string => resolve(root, 'packages', pkg);

const all = ['config', 'contracts', 'domain', 'i18n', 'ui-tokens'];
const built: Record<string, { name: string; exportName: string }> = {
  contracts: { name: 'contracts', exportName: 'errorCodes' },
  domain: { name: 'domain', exportName: 'validatePin' },
  i18n: { name: 'i18n', exportName: 'resolveLocale' },
  'ui-tokens': { name: 'ui-tokens', exportName: 'tokens' },
};

const targets = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (value !== null && typeof value === 'object') return Object.values(value).flatMap(targets);
  return [];
};

describe.each(all)('%s tarball', (pkg) => {
  const files = packFileList(pkgDir(pkg));

  test('contains only publishable files', () => {
    expect(
      files.every(
        (f) =>
          f === 'package.json' ||
          f === 'README.md' ||
          f.startsWith('dist/') ||
          f.startsWith('tsconfig/') ||
          f.startsWith('rules/') ||
          (pkg === 'contracts' && /^schemas\/[a-z0-9.-]+\.json$/.test(f)) ||
          f.endsWith('.js') ||
          f.endsWith('.d.ts'),
      ),
    ).toBe(true);
  });

  test('excludes env files, tests and TypeScript sources', () => {
    expect(files.filter((f) => f.includes('.env'))).toEqual([]);
    expect(files.filter((f) => /(^|\/)test\//.test(f) || /\.test\./.test(f))).toEqual([]);
    expect(
      files.filter(
        (f) =>
          f.startsWith('src/') ||
          (f.endsWith('.ts') && !f.endsWith('.d.ts') && !f.endsWith('.d.cts')),
      ),
    ).toEqual([]);
  });
});

const stagedRoots: string[] = [];
afterAll(() => {
  for (const dir of stagedRoots) rmSync(dir, { recursive: true, force: true });
});

/**
 * Copies a package's published manifest and dist into a scratch node_modules tree so its dependencies
 * resolve to published layouts, not to the workspace sources the dev manifests point at.
 */
const stagePublished = (pkg: string): string => {
  const root = mkdtempSync(join(tmpdir(), 'gastroflow-stage-'));
  stagedRoots.push(root);
  const nodeModules = join(root, 'node_modules');
  const place = (name: string, dir: string): string => {
    const target = join(nodeModules, name);
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, 'package.json'), JSON.stringify(packManifest(dir)));
    cpSync(join(dir, 'dist'), join(target, 'dist'), { recursive: true });
    return target;
  };
  mkdirSync(join(nodeModules, '@kvnann'), { recursive: true });
  symlinkSync(
    realpathSync(resolve(pkgDir('contracts'), 'node_modules/zod')),
    join(nodeModules, 'zod'),
  );
  place('@kvnann/gastroflow-domain', pkgDir('domain'));
  return place(`@kvnann/gastroflow-${pkg}`, pkgDir(pkg));
};

describe.each(Object.keys(built))('%s published entry points', (pkg) => {
  const files = packFileList(pkgDir(pkg));
  const manifest = packManifest(pkgDir(pkg));

  test('exports target dist and every target is in the tarball', () => {
    const entry = targets(manifest.exports?.['.']);
    expect(entry.length).toBeGreaterThanOrEqual(3);
    for (const target of entry) {
      expect(target.startsWith('./dist/')).toBe(true);
      expect(files).toContain(target.slice(2));
    }
    for (const field of [manifest.main, manifest.module, manifest.types]) {
      expect(field?.startsWith('./dist/') || field?.startsWith('dist/')).toBe(true);
      expect(files).toContain((field ?? '').replace(/^\.\//, ''));
    }
  });

  test('built ESM and CJS entries export the public API', async () => {
    const exports = manifest.exports?.['.'] as Record<string, { default: string }>;
    const { exportName } = built[pkg] ?? { exportName: '' };
    const dir = pkg === 'contracts' ? stagePublished(pkg) : pkgDir(pkg);
    const esmPath = resolve(dir, exports['import']?.default ?? '');
    const cjsPath = resolve(dir, exports['require']?.default ?? '');
    const esm = (await import(pathToFileURL(esmPath).href)) as Record<string, unknown>;
    const cjs = createRequire(import.meta.url)(cjsPath) as Record<string, unknown>;
    expect(esm[exportName]).toBeDefined();
    expect(cjs[exportName]).toBeDefined();
  });
});

describe('contracts json schema files', () => {
  const schemaFiles = [
    'schemas/schedule-request.v1.json',
    'schemas/schedule-result.v1.json',
    'schemas/schedule-progress.v1.json',
    'schemas/labor-rule-vectors.v1.json',
  ];

  test('the contracts tarball contains the four files and they parse as JSON', () => {
    const files = packFileList(pkgDir('contracts'));
    expect(files.filter((f) => f.startsWith('schemas/')).sort()).toEqual([...schemaFiles].sort());
    for (const file of schemaFiles) {
      expect(() => JSON.parse(packFileText(pkgDir('contracts'), file))).not.toThrow();
    }
  });

  test('the published exports expose the schema files', () => {
    const manifest = packManifest(pkgDir('contracts'));
    expect(manifest.exports?.['./schemas/*']).toBe('./schemas/*');
  });

  test('no other package ships schemas', () => {
    for (const pkg of all.filter((name) => name !== 'contracts')) {
      expect(packFileList(pkgDir(pkg)).filter((f) => f.startsWith('schemas/'))).toEqual([]);
    }
  });
});

describe('contracts zod dependency', () => {
  test('zod is a peer dependency only and is not bundled', () => {
    const manifest = packManifest(pkgDir('contracts'));
    expect(manifest.peerDependencies).toHaveProperty('zod');
    expect(manifest.dependencies ?? {}).not.toHaveProperty('zod');
    expect(manifest.optionalDependencies ?? {}).not.toHaveProperty('zod');
    const bundle = readFileSync(resolve(pkgDir('contracts'), 'dist/index.mjs'), 'utf8');
    expect(bundle).toMatch(/from ["']zod["']/);
    expect(bundle).not.toContain('ZodError');
  });
});

describe('contracts domain dependency', () => {
  test('domain is a runtime dependency pinned to its version and is not bundled', () => {
    const manifest = packManifest(pkgDir('contracts'));
    const domain = JSON.parse(readFileSync(resolve(pkgDir('domain'), 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(manifest.dependencies?.['@kvnann/gastroflow-domain']).toBe(domain.version);
    const bundle = readFileSync(resolve(pkgDir('contracts'), 'dist/index.mjs'), 'utf8');
    expect(bundle).toMatch(/from ["']@kvnann\/gastroflow-domain["']/);
    expect(bundle).not.toContain('validatePin');
  });
});

describe('config published entry points', () => {
  const files = packFileList(pkgDir('config'));
  const manifest = packManifest(pkgDir('config'));

  test('contains the presets', () => {
    for (const f of [
      'tsconfig/base.json',
      'eslint.js',
      'eslint.d.ts',
      'prettier.js',
      'prettier.d.ts',
    ]) {
      expect(files).toContain(f);
    }
  });

  test('exports resolve to files in the tarball', () => {
    const keys = Object.keys(manifest.exports ?? {});
    expect(keys).toEqual(expect.arrayContaining(['./eslint', './prettier']));
    expect(keys.some((k) => k.startsWith('./tsconfig/'))).toBe(true);
    for (const target of targets(manifest.exports)) {
      expect(files).toContain(target.replace(/^\.\//, ''));
    }
  });
});
