# gastroflow-shared

pnpm workspace that publishes the shared npm packages used across Gastroflow
repositories to the GitHub Packages registry.

## Packages

- `@kvnann/gastroflow-config`: shared ESLint, Prettier and TypeScript configuration.
- `@kvnann/gastroflow-contracts`: zod schemas and TypeScript types for the API contracts.
- `@kvnann/gastroflow-i18n`: translation catalogues and locale helpers (`de` default, `en`).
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

- Pushing to `main` runs the release workflow. It publishes every package
  version that is not yet in the registry (the initial `0.1.0` needs no
  changeset).
- For later releases, run `pnpm changeset` in a pull request, pick the bump
  type and describe the change. After merge, the workflow opens a "version
  packages" pull request; merging it publishes the new version.

Published entry points (`dist` with ESM, CJS and type declarations) are set in
each package's `publishConfig`; `pnpm check:pack` builds, packs every package
and verifies the tarball contents and that the built entries load.
