# Data migration page

This page describes how ServicePulse reports the RavenDB to SQL data migration of the primary ServiceControl instance through the Data migration page, the Dashboard banner and the nav item. ServiceControl owns the migration. This page records only what ServicePulse decides.

## Overview

A primary ServiceControl instance that moves from RavenDB to SQL copies the required categories while it is stopped, and the remaining categories in the background after it opens on SQL. ServicePulse can reach ServiceControl only after the required phase, so the live work it shows is the background copy. ServiceControl decides the phases, the categories, the available actions, the auto-start, the acknowledge step that moves the phase to `none`, and the source totals. See the [migration overview](https://github.com/Particular/ServiceControl/blob/master/docs/migration/ravendb-to-sql-migration-overview.md) and the [decision record](https://github.com/Particular/ServiceControl/blob/master/docs/decisions/2026-11-18-migration-background-copy-control-from-servicepulse.md) for the API, the permissions and the rationale.

ServicePulse follows these rules:

- It calls the migration routes on the primary instance only, following `docs/platform-topology.md`.
- `DataMigrationStore` keeps the answer and derives availability, severity, the poll interval and what the user may do.
- It renders the `kind`, `copy_range` and `available_actions` that the API reports. It never decides from a category id which categories are required, have a date, or offer an action.
- It starts no category on its own. The page offers Start only when a category lists it.
- The store keeps no optimistic state. Every action refreshes the status and returns a result, so the component that started the action shows the toast and places focus, as `docs/guidelines/frontend-stores.md` requires.
- The Events page shows ServiceControl's `Migration` events and links each one to the Data migration page.

## Availability

`DataMigrationStore` refreshes once the route manifest has loaded and maps the answer to `availability`.

| Answer | `availability` | Nav item, banner and page | Poll |
|--------|----------------|---------------------------|------|
| 200 with a phase other than `none`, including `finished` until the user acknowledges it | `available` | The nav item and banner show, and the page shows the migration | 5 s, 60 s once finished |
| 200 with phase `none`, which includes an acknowledged migration, or 501 from a primary that stores data in RavenDB | `not-applicable` | Hidden, and the page redirects to the root | Stopped |
| 404, or no request because the primary reports a version older than the minimum, or because the manifest lists no migration route | `unsupported` | Hidden, and the page shows the not-supported block | Stopped |
| 403, or no request because the manifest denies `GET /api/migration` and lists another migration route | `forbidden` | Hidden, and the page shows an access-denied message | Stopped |
| Any other failure after an answer with a migration | `unreachable` | Shown, and the page shows the last known state with a stale-data line | 5 s, 60 s once finished |
| Any other failure with no earlier answer with a migration | `unreachable` | Hidden, and the page shows an error panel | 60 s |

A 2xx answer that is not a migration status, such as a 204 or a body without `phase`, `copier` or `optional`, counts as a failure.

The minimum version is `minimumSCVersionForDataMigration`. The store reads the version from `EnvironmentAndVersionsStore`. While the version is still unknown because ServicePulse has not read it yet, the store keeps availability `unknown` and sends no status request. It decides once the version arrives, and it rechecks whenever the version changes. Each refresh supersedes any status request in flight, so a late answer cannot override the result for the current version.

Every role that ServiceControl defines holds `error:migration:view`. A manifest that lists none of the migration routes therefore comes from a ServiceControl with role-based access that predates the migration API.

The nav item, the banner and the 5 s poll follow `isLive`: the last answer had a phase other than `none`, and availability is `available` or `unreachable`. A failed poll after a live answer keeps all three and shows the stale-data line, so an operator can tell a stalled copy from a lost connection. The line does not name the latest failure. Its text changes only when the page goes stale, so screen readers do not announce it again on every failed poll. After a 403 the store sends no further request until the page reloads.

Nothing shows before the first answer, so on an instance with a migration the nav item appears after the first poll, once per page load.

## Severity model

- `warning`: phase `failed`, phase `copying` with a Failed category, or a copier that stopped with an error, in a phase other than `cancelling` and `finished`.
- `info`: every other phase of a live migration, including `finished`.
- `none`: every availability that is not live.

ServiceControl keeps the phase `copying` while one category is Failed and another still copies, so the store detects that case itself (`failedWhileCopying`). The nav item, the banner and the overview warn about the Failed category before the remaining copy finishes. While a cancel is pending, a Failed category stays at `info`, because the cancel abandons it.

`phaseKind` gives the three consumers one precedence: copier stopped, then Failed while copying, then the phase ServiceControl reports. Each consumer maps the kind to its own text.

There is no danger level. Nothing in the migration makes ServiceControl unavailable, and Platform health reserves danger for that. A finished migration keeps the `info` mark and the banner until the user acknowledges it, because the user still has to check the result. After that ServiceControl answers with phase `none`, and both disappear.

## Nav item and Dashboard banner

The nav item follows Platform health in the side bar and the rail and drawer rules in `docs/frontend/navigation-shell.md`. It renders when the store is live and the user may call `GET /api/migration`. The severity mark has a tooltip and a hidden text that the link references, because the icon has no text.

The banner is the first element in the first row inside `LicenseNotExpired` on the Dashboard. A wrapper with `role="status"` stays mounted and swaps its content, because screen readers often do not announce a live region that is inserted together with its content. The banner takes its severity from the store, links to the page, and cannot be dismissed. The category counts in its text come from the background categories only.

## Page

When a migration is live, the page shows the overview, the list of categories and, when ServiceControl offers it, the cancel section, in that order. Live work comes first, following "problems first" in `docs/PRODUCT.md`. Cancel comes last because it is final and should be a considered step. Acknowledge sits in the overview, because once the migration is finished it is the only step left.

A visually hidden `role="status"` region in the overview repeats the phase title when it changes. Counts, times and detail text do not change it, so a poll does not trigger an announcement. See `docs/DESIGN.md`, "Motion", for the transitions.

One list shows every category the API reports. A required category shows its label, its state and a Details toggle, with no summary, progress or actions, because ServiceControl copied it before ServicePulse could reach it. An optional category adds a summary, progress, its actions and its copy date.

The copier copies one background category at a time. ServiceControl reports Copying only for the category the running copier is on, and Waiting for the other started categories that are not Paused, Failed or finished.

A percentage needs `source_total`, which ServiceControl sends only for a category it can count cheaply. Without it, or at zero, the row shows no percentage. A Done category shows 100 percent, because rows that expire before the copy reaches them can leave it below its estimate. The time left needs `rows_per_second`, which ServiceControl sends only for the category the copier is running, so the store estimates it for that category and no other. The overview adds a records line over the optional categories. It says "at least" when a category has no total.

### Category order

The list has four groups, in this order:

1. Failed
2. Copying
3. The other in-progress rows: Waiting, Paused, Not started, and any state this version does not know
4. Done and Abandoned together

Rows in the first three groups keep the server order. The copier works on one category at a time, so a row moves only when the copier moves on, or when the row fails, settles or reopens, and the move happens with the badge change. Done and Abandoned rows sort by `settled_at`, newest first, and ties keep the server order. `orderedCategories` in the store holds the order.

Two alternatives were rejected and should not return:

- A per-state ranking of every state. It reshuffled the rows on almost every poll.
- Holding a row in place until two polls agree on its new state. The row then moved seconds after its badge changed.

## Actions and confirmations

ServiceControl lists the actions that each category and the whole migration accept in `available_actions`, and the page offers only those. The category actions are Start, Pause, Resume, Retry and Abandon. The migration actions are Cancel and acknowledge.

- Pause, Resume and Retry run at once.
- Start runs at once. ServiceControl starts every copyable category on its own, so Start shows only while a copyable category has no checkpoint row yet.
- Abandon, Cancel and acknowledge confirm in place with `InlineConfirm`, not in a modal, so the warning appears where the user acted. Acknowledge uses the neutral tone, because nothing is lost.
- An opened confirmation scrolls into view with `block: "nearest"`, so the whole panel and its buttons are visible, and it scrolls without animation when the user prefers reduced motion.
- A confirmation closes when a poll removes its action, for example because another administrator cancelled the migration.
- Change edits the date in place in the row. See "Copy dates".
- After an action succeeds, the button that was used unmounts, so focus moves to the row heading, or to the phase line for Cancel. After a failure, focus returns to the button when it is still there.
- The store shows no toast. A successful Abandon or Cancel shows a success toast. The Cancel toast says that the remaining categories are being abandoned, matching the Being cancelled phase the page shows next. A successful acknowledge shows no toast, because the page redirects to the root. Start, Pause, Resume, Retry and a date change show none, because the row shows the new state. A 409 refreshes the status and shows an info toast with the server's reason. A 403 shows only the toast that `authFetch` raises.
- A successful acknowledge refreshes the status, ServiceControl answers with phase `none`, and the page redirects to the root.
- A 5xx other than 501, or a network error, on a date change leaves the outcome unknown. The store refreshes the status, and the date editor says so.

## Copy dates

A background category with a window has a copies-from date. ServiceControl sends `copy_range` only for those categories, and that field alone decides whether the date section renders. Other categories, and every category from a ServiceControl that predates the field, show no section and need no version check. ServiceControl also decides what a date change does: a later date stops the copy sooner, and an earlier date continues the copy and reopens a Done category. See "Optional data windows" in the migration overview.

- ServiceControl starts a category from `earliest`, one retention period before the current UTC day, so a category that has not started shows no date range and no Change. The latest accepted date is when ServiceControl first opened on SQL. Both come from the response, never from the browser clock.
- After the start, an administrator can change the date until ServiceControl locks it. `copy_range.changeable` and `lock_reason` say whether and why. A lock sentence takes precedence over the sentence for users without the PUT route. Both are plain text, because a disabled button would leave the tab order.
- A category abandoned before it started has `lower_bound: none` in the API, because abandoning creates its checkpoint without a start time. The row checks `started_at` first, so it does not claim that such a category copies everything.
- The row shows the date as a range from today, "Today → 8 Nov 2026, 00:00", or "All data" when there is no lower bound. Screen readers hear "to" in place of the arrow.
- Row texts, lock sentences and the date editor's validation come from `components/datamigration/copiesFrom.ts`.

The administrator picks a day, not a time, when changing the date. ServicePulse uses the zone from `useTimestampZone`, which the All Messages page sets and `AdaptiveTimestamp` follows. It sends the start of the picked day in that zone as an ISO UTC string, raised to `earliest`: `max(startOfDay, earliest)`. `earliest` is a UTC midnight, so in a zone west of UTC the start of the earliest day falls before it, and the clamp applies. "All data" sends `null`.

Change replaces the row's value with a date field, Save and Cancel, and an "All data" checkbox when `accepts_no_lower_bound` is set. The field opens on the stored day and takes focus; with "All data" stored, the checkbox takes focus instead. Save stays disabled until the administrator picks a different day or changes the checkbox. Picking the stored bound's own day counts as no change. The stored date is not always the start of its day in the active zone, so sending the start of that day would send an earlier instant and could reopen a Done category. The editor therefore cannot move a date to the start of its own day, although the API accepts that change.

The editor shows no explanation of the effect. Below the field it shows only a date outside `earliest` and `latest`, or ServiceControl's refusal. Save reads "Save and finish the migration" when the category is the last outstanding one and the copy has already passed the new date. Escape and Cancel close the editor without sending and return focus to Change. After a save, the editor closes and focus returns to Change, or to the row heading when the date is locked. A refusal that also locks the date closes the editor and shows an error toast, because the editor has nowhere left to show it.

The editor reads the category from the store, so the poll updates the row while the editor is open. When ServiceControl locks the date, the editor closes and focus moves to the row heading. Two administrators can change the same date, and the last write wins. ServicePulse sends no `If-Match`, because `version` rises with every committed batch. ServiceControl records every change with both dates in the event log.

## Dates and times

Every absolute date and time on the page uses one format: a medium date and a short time without seconds, such as "Nov 18, 2026, 8:03 AM". This covers the overview's Started time, the Started and Completed times in a row's Details, the date range, the time ServiceControl opened on SQL, and the time the stale-data line says the state was loaded. `formatMigrationDateTime` in `composables/migrationDateFormat.ts` formats them in the zone from `useTimestampZone`, and `MigrationTimestamp` renders the row and overview times with the dual-zone tooltip. Relative times, such as "Last progress a month ago", stay relative.

## Permissions

ServicePulse gates each control on its route with `canCall` and the `my/routes` manifest. When authentication is off or no manifest loads, gating fails open and ServiceControl's answer decides.

- `GET /api/migration` needs `error:migration:view`, which every role holds. It gates the nav item, the banner, the page and the poll.
- Every action needs `error:migration:manage`, which only the administrator role holds. Each button sits in `PermissionGate` and is disabled when the user may not call its route.
- ServiceControl sends `last_error` and `copier.last_error` only to callers with `error:migration:manage`, because the text can contain the RavenDB URL and data directory. Every caller gets `has_error`, and the row shows a generic error note when `last_error` is absent.
- The User Permissions page lists a Data migration group only while the primary reports the minimum version or later. The group does not read the migration store, so an instance without a migration still lists it.

## Polling

Every component that reads migration data calls `useDataMigrationStoreAutoRefresh()`: the side bar, the Dashboard banner and the page. The side bar is mounted on every view of the full layout, so the poll runs while the nav item is hidden. The consumers share one poll. It starts with the first consumer, refreshes at once for each later one, and stops with the last one that unmounts.

The store sets the interval: 5 s while a migration is live and not finished, 60 s for a finished migration, a failure and the time before the first answer, and 0 when availability is `forbidden`, `not-applicable` or `unsupported`. An interval of 0 stops the poll, and a later positive interval starts it again while a consumer is mounted.

Without a migration the store sends no request on a timer. A migration starts only while ServiceControl is stopped, so ServicePulse loses its connection first. The store refreshes when the connection to ServiceControl returns, after it rereads the primary's version, because the environment store refreshes the version only hourly and a restart can be an upgrade. It also refreshes when the version changes, so a ServiceControl upgrade clears an `unsupported` answer from the older version. The connection check runs every 5 s, so a restart that ends between two checks goes unnoticed until the page reloads.

Each refresh gets a sequence number. The store applies the answer or the failure of the newest refresh only, so a poll that answers late cannot undo what an action's refresh already showed.

## Testing

The `data-migration` mock scenario starts a migration in the `copying` phase, and `window.__dataMigration` switches the status, patches categories, advances the copy and forces refused or unconfirmed requests at runtime. The helpers are defined in `src/Frontend/test/mocks/data-migration-state.ts`. See `docs/frontend/testing-basics.md` for how to run the mock scenarios and the specs. A check against a real ServiceControl needs a Debug build started with `SERVICECONTROL_MIGRATION_ALLOW_UNRELEASED=true` and a SQL database with seeded checkpoint rows.

The API contract fixtures in `src/Frontend/test/mocks/data-migration-contract/` are byte-identical copies of ServiceControl's `MigrationApiContractApprovals.*.approved.txt` files. When ServiceControl regenerates them, copy them again from `src/Frontend`, then run the data migration specs:

```bash
for n in None NotStarted Waiting Copying Paused Cancelling Failed.manage Failed.reader Stopped.manage Stopped.reader Finished ActionOutcomes CopiesFromOutcomes; do
  cp <ServiceControl>/src/ServiceControl.UnitTests/ApprovalFiles/MigrationApiContractApprovals.$n.approved.txt test/mocks/data-migration-contract/$n.json
done
```
