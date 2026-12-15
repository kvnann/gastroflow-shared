# gastroflow-shared

pnpm workspace that publishes the shared npm packages used across Gastroflow
repositories to the GitHub Packages registry.

## Packages

- `@kvnann/gastroflow-config`: shared ESLint, Prettier and TypeScript configuration.
- `@kvnann/gastroflow-contracts`: zod schemas and TypeScript types for the API contracts (`zod` ^4 is a peer dependency).
- `@kvnann/gastroflow-domain`: pure business rules (permissions and grants, vacation minimum, PIN, age) without runtime dependencies. `@kvnann/gastroflow-contracts` depends on it at runtime.
- `@kvnann/gastroflow-i18n`: translation catalogues and locale helpers (`de` default, `en`).
  Strings use the i18next built-in format: `{{name}}` interpolation and `_one` / `_other`
  plural keys resolved with `count` (decided in ADR 0001 in the docs repository).
- `@kvnann/gastroflow-ui-tokens`: design tokens shared by web and mobile clients.

## Local setup

Requirements: Node 24 and pnpm 11.

Installing `@kvnann/*` packages needs a GitHub token with the `read:packages`
scope, exposed as `NODE_AUTH_TOKEN`. The project `.npmrc` only sets the
registry; credentials live in your user-level `~/.npmrc` as an environment
reference, never as a plaintext token and never in this repository:

```ini
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

```sh
export NODE_AUTH_TOKEN=<token>
pnpm install
```

Install the pre-commit hooks (secret scan and formatting check):

```sh
brew install gitleaks lefthook && lefthook install
```

## Scripts

- `pnpm lint`: lint every package.
- `pnpm typecheck`: type-check every package.
- `pnpm test`: run every package's tests.
- `pnpm build`: build every publishable package.
- `pnpm check:pack`: build, pack and verify the publishable tarballs.

## Release flow

Releases are versioned with Changesets and published to GitHub Packages from CI.
The four packages are versioned together (`fixed` group), so every release
bumps all of them to the same version.

- The release job lives in the CI workflow (`ci.yml`) and runs only on a push to
  `main`, after the secret scan and the `check` job (lint, typecheck, tests,
  pack check) have passed.
- The first push to `main` publishes `0.1.0` of every package; it needs no
  changeset.
- Later releases need a changeset: run `pnpm changeset` in a pull request, pick
  the bump type and describe the change. After merge, the workflow opens a
  "version packages" pull request; merging it publishes the new version.
- The action runs `pnpm version-packages` (`changeset version`, then regeneration of the
  contracts JSON Schema files, whose `generatedFrom` field embeds the domain version). Run the
  same script locally when a release commit carries the version bump itself, and commit the
  changed `package.json`, `CHANGELOG.md` and `schemas/` files.
- The repository setting "Allow GitHub Actions to create and approve pull
  requests" (Settings, Actions, General) must be enabled, otherwise the version
  pull request cannot be created.

Published entry points (`dist` with ESM, CJS and type declarations) are set in
each package's `publishConfig`; `pnpm check:pack` builds, packs every package
and verifies the tarball contents and that the built entries load.
