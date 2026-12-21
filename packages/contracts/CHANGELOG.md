# @kvnann/gastroflow-contracts

## 0.11.0

### Minor Changes

- Payroll: versioned payroll rule set, surcharge minutes by clock time, `calculatePayroll` for gross pay per worker and store, payroll contracts (surcharge rules, runs, lines, exports, summary, settings, personnel numbers) and texts.

### Patch Changes

- Updated dependencies
  - @kvnann/gastroflow-domain@0.11.0

## 0.10.0

### Minor Changes

- Time tracking and kiosk contracts for Phase 4.

  - domain: `deriveTimeEntries` (sessions, breaks, plan overlap, unplanned time, flags, no-shows, corrections), `currentClockState`, `allowedTimeEvents`, `effectiveEventTime`, `unplannedSummary`, month helpers (`monthOf`, `monthRange`, `monthLockDue`), time recording rule set `DE-2026-01` (`timeRecordingRulesFor`) and `timeTrackingDefaults`.
  - contracts: kiosk pairing and device-authenticated kiosk endpoints (`auth: 'device'`, `Authorization: Device <token>`), time entries, corrections, unplanned-time decisions, month status, time tracking settings, the `time.status` realtime event, the `time_correction.created` notification, new error codes and audit actions.
  - i18n: German and English texts for time tracking and the kiosk.

### Patch Changes

- Updated dependencies
  - @kvnann/gastroflow-domain@0.10.0

## 0.9.1

### Patch Changes

- Additions found while building the Phase 3 API.

  - contracts: audit actions `absence.vacation_recounted`, `schedule_run.failed`, `schedule_run.expired`; absence warning `VACATION_RECOUNTED`; optional `version` when submitting an availability response.
  - i18n: German and English texts for the new audit actions and warning.

- Updated dependencies
  - @kvnann/gastroflow-domain@0.9.1

## 0.9.0

### Minor Changes

- Availability, absences and scheduler groundwork for Phase 3.

  - domain: German public holidays per state (`publicHolidays`, `holidayRegions`, `publicHolidayKeys`), vacation rule set `DE-2026-01` (`vacationRulesFor`) and half-day based vacation entitlement, day counting and yearly balance with carry-over. `minimumVacationDays` is deprecated in favour of `statutoryMinimumHalfDays`.
  - contracts: availability requests and responses, absences, vacation balances and adjustments, public holidays, schedule runs; additive `workingWeekdays` on contracts, `activeRun` on plans and `date` in push data; eight new notification types.
  - contracts: versioned job contract between backend and solver (`schedule.generate`, `schedule.result`) published as JSON Schema files under `schemas/` together with labor-rule test vectors.
  - i18n: availability, absences, scheduler and holiday names in German and English, plus the new errors, audit actions and notifications.

### Patch Changes

- Updated dependencies
  - @kvnann/gastroflow-domain@0.9.0

## 0.8.0

### Patch Changes

- @kvnann/gastroflow-domain@0.8.0

## 0.7.0

### Patch Changes

- @kvnann/gastroflow-domain@0.7.0

## 0.6.0

### Minor Changes

- add the Phase 2 shift planning contracts: labor rule checks and store-local date helpers in the domain package; scheduling settings, staffing requirement and exception, shift plan, shift, claim, notification, push token and realtime contracts with their endpoints; new error codes (`ALREADY_MEMBER`, `INVITATION_PENDING`, `STORE_ARCHIVED` and the shift planning codes) and audit actions; `LevelGrant`, `ownerTwoFactorGraceDays` and `auditEntrySchema.redacted`; German and English texts for shift planning, scheduling and notifications. `TokenStore.setTokens` takes an optional second argument `{ userId }`, which is additive: stores that ignore it keep working. `pushDataSchema` and `PushData` describe the `data` of a push message, `NotificationPayload<T>` names the payload of one notification type, and `shiftNotClaimableDetailsSchema` types the details of `SHIFT_NOT_CLAIMABLE`. `shift_claim.rejected` payloads carry a required `reasonCode` (`taken` or `manager`) next to the optional `reason`. `shifts.changed` may list up to 400 dates, and the scheduling bounds come from the rule set DE-2026-01.

### Patch Changes

- Updated dependencies
  - @kvnann/gastroflow-domain@0.6.0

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
