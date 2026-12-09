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

## Release flow

Releases are versioned with Changesets and published from CI. The release
workflow is added together with the Changesets setup (Task 8); until then no
package is published.
