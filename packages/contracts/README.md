# @kvnann/gastroflow-contracts

Zod contracts shared by the Gastroflow backend, web dashboard and mobile app.

## Scheduler job contract

The backend and the Python solver exchange BullMQ jobs on the queues `schedule.generate` (request)
and `schedule.result` (result); the job id is the run id. The payloads are defined in
`src/schedule.ts` and published as JSON Schema (draft 2020-12) next to the compiled code:

| File                                 | Describes                                                      |
| ------------------------------------ | -------------------------------------------------------------- |
| `schemas/schedule-request.v1.json`   | `schedule.generate` payload, input side (unknown keys allowed) |
| `schemas/schedule-result.v1.json`    | `schedule.result` payload, output side                         |
| `schemas/schedule-progress.v1.json`  | progress messages                                              |
| `schemas/labor-rule-vectors.v1.json` | labor-rule test vectors                                        |

The files are importable as `@kvnann/gastroflow-contracts/schemas/<name>.json`.

### Regenerating the files

The files are generated and committed. A drift test fails when a Zod schema, the vector case list
or the domain package version (`generatedFrom`) changes without regenerating them:

```sh
pnpm --filter @kvnann/gastroflow-contracts schemas:write
```

A version bump changes `generatedFrom`, so the root script `pnpm version-packages` bumps the
versions and regenerates the files in one step.

Additive optional fields keep `schemaVersion: 1`; any other change is version 2 with new
`*.v2.json` files next to the old ones.

### How the solver consumes them

The solver validates every `schedule.generate` payload against `schedule-request.v1.json` and
rejects a payload with another `schemaVersion` using the error code `UNSUPPORTED_VERSION`. It
validates its own result against `schedule-result.v1.json` before sending it.

`labor-rule-vectors.v1.json` holds cases the solver's port of the labor rules must reproduce:

- `instants`: wall-clock date, time and IANA zone to the expected UTC instant (a time in a
  spring-forward gap moves forward by the gap, an ambiguous time takes the earlier instant).
- `breaks`: the expected suggested break for a shift span, for adults and minors.
- `cases`: a candidate shift and the person's other shifts against the given rule set, with the
  expected violations in report order (`null` when the candidate has no positive length). A
  worker counts as a minor on dates before `adultFrom` and may work the relaxed hours from
  `relaxedFrom`; `null` means adult.

The expected values come from the TypeScript implementation in `@kvnann/gastroflow-domain`.

## Rules the JSON Schema files cannot express

`z.toJSONSchema` drops refinements, so the published schema files only check shapes and patterns.
The solver must enforce these rules itself (the Zod contract does, in the backend):

- `period.from` is a Monday, `period.to` a Sunday, and the period spans 7 to 42 days (1 to 6 weeks).
- `demand` has exactly one entry per date of the period, in ascending date order.
- `months` lists every calendar month the period touches.
- A result with `status: 'error'` carries a non-null `error`; any other status carries `error: null`.

## Notes on validation

- Staffing windows are checked for overlap within one weekday only; a window that ends after
  midnight is not compared with the next day's windows.
- `dateRangeQuerySchema(366)` allows at most 366 days, so a full year needs
  `to = addDays(from, 365)`.

## Kiosk device auth

Endpoints under `/v1/kiosk/` (except `pair`) use `auth: 'device'`. The client sends
`Authorization: Device <token>` from the `deviceToken` option and never a user bearer token; a user
endpoint never receives the device token. A 401 on a device endpoint is returned as an error and
does not refresh or end the user session. A PIN is accepted only by `kiosk.verify`, `kiosk.unpair`
and events with `pin` auth; responses never contain it.

## Effective time of kiosk events

Every event batch carries the tablet's `sentAt`. The server computes
`skew = received_at - sentAt` and, when `|skew|` exceeds the drift tolerance (2 minutes), derives
with `effectiveAt = occurredAt + skew`; `occurredAt` and the skew stay stored and the entry is
flagged `clock_drift`. `effectiveEventTime` in `@kvnann/gastroflow-domain` implements the rule.

## Payroll

- **Rounding:** every amount is integer cents, rounded half up once per item (one pay component at
  one rate). A line's gross is the sum of its items, member and business totals are sums of lines
  and are never re-rounded; `payrollLineSchema` rejects a line whose gross differs from its items.
  Percentages are basis points (`2500` = 25 %), rates are cents per hour (at most 1 000 000).
- **Run lifecycle:** `draft` → `finalized` → `exported`; a finalized run is replaced by a correction
  run and becomes `superseded`; a draft that is recalculated is `discarded` and not listed. A run
  can only be calculated for a locked month (`PAYROLL_MONTH_NOT_LOCKED` carries `lockDueAt`).
  `stale` tells that the inputs changed after the calculation; a finalized run never changes.
- **Download flow:** `payrollExports.create` stores the file, `payrollExports.download` returns a
  URL that is valid for 60 seconds. Open it once and never store it. No amount appears in a path,
  a query, an error detail, an audit payload type or a notification.
- Warning codes unknown to a client are dropped from line and summary lists; an unknown run status
  fails parsing on purpose.
- The payroll contracts are not part of the solver job schema.
