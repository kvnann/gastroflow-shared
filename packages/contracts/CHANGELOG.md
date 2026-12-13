# @kvnann/gastroflow-contracts

## 0.5.0

### Patch Changes

- Updated dependencies
  - @kvnann/gastroflow-domain@0.5.0

## 0.4.0

### Minor Changes

- ebf79f4: add the Phase 1 business and people contracts: a new domain rules package (permissions and grants with exported rejection reasons and store roles, vacation minimum, PIN, age); business, store, membership (with PIN status), member, invitation, owner, permission, PIN, employment contract, pay override, audit (with action list and date filters) and platform contracts; error details schemas for `GRANT_NOT_ALLOWED` and `VACATION_BELOW_MINIMUM`; `pageLimitSchema` and `instantSchema`; Phase 1 translations, including audit actions, grant rejection reasons and the invitation email; and a strong input border token. Responses tolerate values a newer server adds: unknown permission sections, contract warnings and stale-grant reasons are dropped, and unknown error codes are read as `INTERNAL`.

  Breaking: token responses now require `userId`. Clients on 0.4.0 reject register, login and refresh responses without it (`INVALID_RESPONSE`, so nobody can sign in), so deploy a backend that sends `userId` from register, login and refresh before releasing web or mobile on 0.4.0.

### Patch Changes

- Updated dependencies [ebf79f4]
  - @kvnann/gastroflow-domain@0.4.0

## 0.3.0

No changes in this release.

## 0.2.0

### Minor Changes

- 9eec95d: Require the current password when enabling two-factor authentication.
