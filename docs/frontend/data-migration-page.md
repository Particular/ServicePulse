# Data migration page

This document describes the Data migration page, the Dashboard banner and the nav item that report the RavenDB to SQL data migration of the primary ServiceControl instance, and how to test them manually and automatically.

For the shared frontend mock and Vitest workflow, see `docs/frontend/testing-basics.md`.

## Overview

A primary ServiceControl instance that moves from RavenDB to SQL copies its data in two phases. `--start-data-migration` copies the required categories while ServiceControl is stopped. ServiceControl then opens on SQL, starts the background categories (`kind: "optional"` in the API) itself, and copies them while it keeps running. ServicePulse can reach ServiceControl only after the required phase, so the live work it shows is the background copy, and the required phase is history. A category that ServiceControl has not started, for example one that this version cannot copy, stays Not started and offers Start or Abandon.

ServicePulse:

- reads `GET /api/migration`
- acts on one background category with `POST /api/migration/categories/{categoryId}/start`, `/pause`, `/resume`, `/retry` and `/abandon`, on the whole migration with `POST /api/migration/cancel` and `POST /api/migration/acknowledge`, and on a category's copy date with `PUT /api/migration/categories/{categoryId}/copies-from`
- calls these routes on the primary instance only, following `docs/platform-topology.md`
- keeps the answer in `DataMigrationStore`, which derives availability, severity, the poll interval and what the user may do
- polls while a consumer is mounted: the side bar, which keeps the nav item working on every view of the full layout, the Dashboard banner, and the Data migration page
- renders whatever `kind`, `copy_range` and `available_actions` the API reports, and never decides from a category id which categories are required, copied in the background, have a date, or offer an action
- starts no category on its own: ServiceControl auto-starts them, and the page offers Start only when a category lists it

An administrator controls each background category on its own row: Start, Pause, Resume, Retry and Abandon. Cancel, at the end of the page, abandons every unfinished category at once. Once the migration is finished, ServiceControl no longer offers Cancel, and "Mark migration complete" in the overview at the top removes the page and the nav item. ServiceControl lists the actions that apply to each category and to the migration in its `available_actions`, and the page offers only those.

## Availability

`DataMigrationStore.refresh()` waits for the route manifest, checks the ServiceControl version, fetches `migration`, and maps the answer to `availability`:

| Answer | `availability` | Nav item | Dashboard banner | Page | Poll |
|--------|----------------|----------|------------------|------|------|
| 200 with a phase other than `none`, including `finished` until the user marks it complete | `available` | Shown | Shown | The migration | 5 s, 60 s once finished |
| 200 with phase `none`, which includes a migration that was marked complete | `not-applicable` | Hidden | Hidden | Redirects to the root | Stopped |
| 501, from a primary that stores data in RavenDB | `not-applicable` | Hidden | Hidden | Redirects to the root | Stopped |
| No request: the primary reports a version older than 7.1.0 in `X-Particular-Version`, or its version has not loaded yet | `unsupported` | Hidden | Hidden | The not-supported block from `components/notsupported.css` | Stopped |
| 404, from a ServiceControl without the API | `unsupported` | Hidden | Hidden | The not-supported block from `components/notsupported.css` | Stopped |
| No request: the manifest lists none of the migration routes | `unsupported` | Hidden | Hidden | The not-supported block from `components/notsupported.css` | Stopped |
| 403, or no request because the manifest denies `GET /api/migration` and lists another migration route | `forbidden` | Hidden | Hidden | An access-denied message | Stopped |
| Any other failure after an answer with a migration | `unreachable` | Shown | Shown | The last known state with a stale-data line | 5 s, 60 s once finished |
| Any other failure with no earlier answer with a migration | `unreachable` | Hidden | Hidden | An error panel | 60 s |

A 2xx answer that is not a migration status, such as a 204 or a body without `phase`, `copier` or `optional`, counts as a failure. `normalizeMigrationStatus` throws "ServiceControl returned a migration status that this version of ServicePulse cannot read.", and the page shows that text as the load error.

The nav item, the banner and the 5 s poll follow `isLive`: the last answer had a phase other than `none`, and `availability` is `available` or `unreachable`. A failed poll after a live answer keeps all three, and `isStale` shows the stale-data line (`role="status"`), so an operator can tell a stalled copy from a lost connection. The line reads "ServiceControl did not answer. Showing the last known state, loaded {time}.", with the time of the last successful load (`lastLoadedAt`). It does not name the latest failure, so its text changes only when the page goes stale and screen readers do not announce it again on every failed poll. After a 403 from ServiceControl, the store sends no further request until the page reloads.

`minimumSCVersionForDataMigration` in `components/datamigration/isDataMigrationSupported.ts` sets the minimum version, and the not-supported block names it. The store reads the version from `EnvironmentAndVersionsStore`, which `BackendChecksNotifications` refreshes. Until that version loads it is empty and does not gate, so the manifest and the 404 still detect an older ServiceControl. When the version check changes, the store refreshes at once. The refresh supersedes a status request in flight, so a version older than the minimum hides the migration even when the answer arrives later, and an upgrade to the minimum loads it.

Every role that ServiceControl defines holds `error:migration:view`. A manifest that lists none of the migration routes therefore comes from a ServiceControl with role-based access (6.18 or later) that predates the migration API, and the store reports it as `unsupported` without sending the request.

Nothing shows before the first answer, so on an instance with a migration the nav item appears after the first poll, once per page load.

## Severity model

| Severity | When | Nav mark | Banner |
|----------|------|----------|--------|
| `warning` | Phase `failed`, phase `copying` with a Failed category, or the copier stopped with an error (`copier.run_state` is `stopped` and `copier.has_error` is true) in a phase other than `cancelling` and `finished` | Warning | Warning style |
| `info` | Phases `notStarted`, `waiting`, `paused`, `cancelling` and `finished`, and phase `copying` with no Failed category | Info | Info style |
| `none` | Every availability that is not live | No mark | Hidden |

ServiceControl picks the phase from the unfinished background categories in this order: `copying` when any category it can copy is Copying, then `failed`, `paused`, `waiting` for categories that this version cannot copy, and `notStarted`. The phase stays `copying` when one category is Failed and another still copies. The store's `failedWhileCopying` detects that case, so the nav item, the banner and the overview warn about the Failed category before the remaining copy finishes. While a cancel is pending, a Failed category stays at info, because the cancel abandons it.

The store gives the nav item, the banner and the overview one precedence for these states through `phaseKind`: `copierStopped`, then `failedWhileCopying`, then the phase ServiceControl reports. Each component maps the kind to its own text, and `namesIn(state)` gives the labels of the background categories in an operator state.

There is no danger level. Nothing in the migration makes ServiceControl unavailable, and Platform health reserves danger for that. A finished migration keeps the info mark and the banner until the user marks it complete, because the user still has to check the result. After that ServiceControl answers with phase `none`, and both disappear.

## Nav item and Dashboard banner

`DataMigrationMenuItem` follows Platform health in `NavigationSideBar.vue`. It renders when `showNavItem` is true and the user may call `GET /api/migration`. It has the `faDatabase` icon and the label "Data migration" in a `.side-bar-label`, so it follows the rail and drawer rules in `docs/frontend/navigation-shell.md`. The severity mark has a tooltip, and a hidden element that the link references with `aria-describedby` names the state, because the `ExclamationMark` icon has no text.

`DataMigrationBanner` is the first element in the first row inside `LicenseNotExpired` on the Dashboard. It is a wrapper with `role="status"` that stays mounted and swaps its content, because screen readers often do not announce a live region that is inserted together with its content. It renders `PageBanner` with the severity above and `actionTo` set to the Data migration page. It cannot be dismissed. It hides when ServiceControl answers with phase `none`, which happens once the user has marked the finished migration complete.

| State | Severity | Title | Description |
|-------|----------|-------|-------------|
| `notStarted` | info | Data migration waiting to start | {not started} of {total} data categories are not started. Start or abandon them on the data migration page. |
| `waiting` | info | Data migration in progress | {done} of {total} categories done. |
| `copying` | info | Data migration in progress | ServiceControl is copying data from RavenDB in the background. {done} of {total} categories done. |
| `paused` | info | Data migration paused | {Categories} is paused. RavenDB keeps deleting data older than its retention while a category is paused; whatever expires before the copy reaches it is not copied. |
| `cancelling` | info | Data migration is being cancelled | The remaining categories are being abandoned. |
| `finished` | info | Data migration finished | Check the result and mark the migration complete on the data migration page. |
| `failed` | warning | Data migration needs attention | {Categories} is Failed. Retry or abandon it, or cancel the remaining migration. |
| `copying` with a Failed category | warning | Data migration needs attention | {Categories} is Failed. Retry or abandon it, or cancel the remaining migration. ServiceControl keeps copying the other categories in the background. |
| Copier stopped with an error | warning | Data migration cannot reach RavenDB | The background copy stopped. Resume the category to try again, or cancel the remaining migration. |

`{Categories}` names the categories in that state, and the verb and pronoun agree with their number: "Event log and Archived and resolved failed messages are Failed. Retry or abandon them". The Failed sentence offers Retry only when a Failed category lists `retry` in `available_actions`. The event log cannot be retried, so a Failed event log on its own reads "Event log is Failed. Abandon it, or cancel the remaining migration." `{done}`, `{not started}` and `{total}` come from the background (optional) category counts. An earlier copy date that reopens a Done category lowers `{done}` by one. In `waiting`, no remaining background category can be copied with the running build or configuration, so the banner does not say that ServiceControl is copying.

## Page behavior

`DataMigrationView.vue` follows `PlatformHealthView.vue`: a container and a header row that stacks under 600 px. When a migration is live, the page shows the overview, the list of categories and, when ServiceControl offers it, the cancel section, in that order. Live work comes first, following "problems first" in `docs/PRODUCT.md`. Cancel comes last because it is final and should be a considered step, not the first control. Acknowledge sits in the overview instead, because once the migration is finished it is the only step left.

### Overview

`MigrationOverview` is a box with a left border in the phase's color: the info color, the warning color when the severity is `warning`, and green once the migration is finished. It shows:

- the phase line, with `StatusIcon` and text
- the detail sentence from the table below, when the phase has one
- the records line, when it applies (see "Counts and the records line")
- one line with the start time and the last progress
- the copier's error, when `copier.has_error` is true
- the acknowledge section, when ServiceControl offers `acknowledge`

A visually hidden `role="status"` region with `aria-live="polite"` repeats the phase title when it changes, so a poll that turns the phase into "Needs attention" or "The background copy stopped" is announced. It is empty on first render, and counts, times and detail text do not change it.

When the phase changes, the new icon, title and detail text fade in, and the acknowledge section slides open when it appears. See `docs/DESIGN.md`, "Motion".

| Phase | Title | Detail |
|-------|-------|--------|
| `notStarted` | Waiting to start | No data category is copying. Start or abandon each one below. SQL retention deletes nothing until every category is Done or Abandoned. |
| `waiting` | Waiting to copy | This version of ServiceControl cannot copy the categories that are left. |
| `copying` | Copying in the background | ServiceControl keeps working as usual while it copies the remaining categories from RavenDB. |
| `paused` | Paused | The banner's paused sentence |
| `cancelling` | Being cancelled | The remaining categories are being abandoned. |
| `failed` | Needs attention | The banner's Failed sentence |
| `copying` with a Failed category | Needs attention | The banner's sentence for this state |
| `finished` | Migration finished | Every category was copied, or {names} was abandoned |
| Copier stopped with an error, in a phase other than `cancelling` and `finished` | The background copy stopped | It stopped on an error. Resume the category to try again, or cancel the remaining migration. |

The finished and cancelling texts add "Copy dates can no longer change." when any category has `copy_range`.

While the migration is cancelling or finished, no category offers Resume and Cancel is gone, so a stopped copier does not change the phase text or the severity. The overview still shows the copier's error.

### Cancel

`CancelMigrationSection` renders at the end of the page when `available_actions` lists `cancel`. It says when ServiceControl opened on SQL, "from here the migration can only finish or be cancelled", and that Cancel abandons every category that is still outstanding, next to a `danger` `ActionButton` "Cancel migration".

Cancel sits in `PermissionGate`, with the inner button disabled when the user may not call its route. It confirms in place rather than in a modal: the button replaces the section's content with an `InlineConfirm`, so the warning appears where the user acted.

- heading: "Cancel the data migration?"
- body: "Cancel keeps ServiceControl on SQL. It does not move the instance back to RavenDB. The categories still outstanding ({names}) are abandoned, which is final."
- second paragraph: "The activity feed will not show events from before the migration."
- buttons: "Yes, cancel the migration" and "Keep migrating"

Focus moves to the warning's heading when it appears. "Keep migrating" or Escape restores the section and returns focus to the Cancel button. While the request runs, the confirm button shows its loading state. `DataMigrationView`, which stays mounted, moves focus to the phase line when the section disappears while the user's own cancel request runs, because the section unmounts with the refresh. That covers a successful cancel and a refusal after which the status no longer offers cancel, such as a 409 because the migration finished or another administrator cancelled it. After any other failure, the section stays and focus moves to the Cancel button.

### Acknowledge

`MigrationOverview` renders `AcknowledgeMigrationSection` at the bottom of the overview box, below a divider, when `available_actions` lists `acknowledge`. ServiceControl lists it when the phase is `finished` and the user has not yet marked it complete, and it does not offer cancel then, so the page never shows both. The overview's phase line "Migration finished" heads it, so the section has no heading of its own. It reads "Once you have checked the result, mark the migration complete. That removes the Data migration page and its nav item.", next to a primary `ActionButton` "Mark migration complete".

It sits in `PermissionGate`, with the button disabled when the user may not call `POST /api/migration/acknowledge`. It confirms in place with a neutral `InlineConfirm`, because nothing is lost:

- heading: "Mark the migration complete?"
- body: "The Data migration page and its nav item will no longer be available."
- buttons: "Yes, mark it complete" and "Not yet"

Focus moves to the warning's heading when it appears. "Not yet" or Escape restores the section and returns focus to the button. While the request runs, the confirm button shows its loading state. After a failure, the section returns and focus moves to the button. After a success, the store refreshes, ServiceControl answers with phase `none`, and the page redirects to the root.

### Categories

One section lists every category the API reports, required and optional, under the heading "Categories". The heading carries the counts over all categories, for example "16 of 19 Done, 1 Copying, 2 Waiting" (Done, Not started, Copying, Waiting, Paused, Failed and Abandoned, in that order, leaving out zero counts). Each category is a `CategoryRow` in one list. A row takes the state it needs, so a Done category takes one line.

The copier copies one background category at a time. ServiceControl reports `operator_state: "copying"` only for the category the running copier is on (`copier.current_category_id`), and `"waiting"` for every other started category that is not Paused, Failed or finished. A category that must follow another (`must_follow`) and waits for it is Waiting too, with no error. The phase stays `copying` while any category is Copying or Waiting.

#### Order

The list has four groups:

1. Failed
2. Copying
3. The other in-progress rows: Waiting, Paused, Not started, and any state this version does not know
4. Done and Abandoned together

Rows in the first three groups keep the server order, whatever their state or start time. The copier works on one category at a time, so a row moves only when the copier moves to another category, or when the row fails, settles or reopens, and the move happens with the badge change. Done and Abandoned rows sort by `settled_at`, newest first, so the oldest Done category is at the bottom. Rows that tie keep the server order. `DataMigrationStore.orderedCategories` holds the order.

The list is a `TransitionGroup` named `category-reorder`. A row that changes position slides to its new place over `--sp-motion-duration`. Rows that appear or disappear do not animate.

A `CategoryRow` watches its category's `operator_state`. When the value changes while the row is on screen, the row shows a tint that fades out over 1.5s, and a second change starts it again. A row that mounts, whether on first load or when the user returns to the page, does not show it. The tint is aria-hidden and decorative.

#### Required rows

A row for a category without `kind: "optional"`, including one without a `kind` such as `RetryBatchHistory`, shows its label, its `StateBadge`, normally Done, and the Details toggle, with the same counts and times as an optional row. It has no summary, no progress bar and no actions, because ServiceControl copied it before ServicePulse could reach it.

#### Optional rows

An optional row always shows:

- a header with the category label, a `StateBadge` that names the operator state (Not started, Copying, Waiting, Paused, Done, Failed or Abandoned), a summary when the rules in "Counts and the records line" give one, which includes "0 of {source_total}" on a Not started category that has a total, the Details toggle and the category actions (see "Category actions"); a state that this version does not know shows its raw value in the neutral Not started badge; `categoryLabel(id)` falls back to the raw id, and the heading has `tabindex="-1"` and an id, so focus can move to it, and `aria-describedby` pointing at the badge, so focus on the heading reads the state as well as the label
- the "Copies from" row of the copy dates section when the category has `copy_range` (see "Copy dates")

It adds, when they apply:

- a muted note when `copyable` is false: "This version of ServiceControl cannot copy this category, so it cannot be started." for a category that has not started, and "This version of ServiceControl cannot copy this category, so it waits for a version that can." for a Copying, Waiting or Paused one
- a muted note on a Waiting category whose `must_follow` category cannot run until someone acts, because it is Paused, Failed or Not started: "Waits for {label}, which is paused. Resume or abandon {label} to copy this category.", with "which is Failed. Retry or abandon" and "which has not started. Start or abandon" for the other two; while the category it must follow is Copying or Waiting, the row shows only its badge
- a `ProgressBar` with the percentage, and the time left, for a category that is neither Done nor Abandoned, when the rules in "Progress, percentage and time left" allow them
- an error note with `last_error` for users with `error:migration:manage`, or "An error was recorded. Details are in the ServiceControl log." when `has_error` is true and the response has no `last_error`; the note is a block under the visible heading "Error" inside the row and not a landmark, because several failed rows would each add a region with the same name

The Details toggle is a button named "Details for {label}" with `aria-expanded` and `aria-controls`. It starts closed and reveals:

- the progress sentence from the "Progress" table in "Copy dates"
- the copied, skipped and already present counts, and the started, last progress and settled times, with `AdaptiveTimestamp` and `TimeSince`
- the skip reasons, when there are any; a benign reason reads "(harmless)"

#### Counts and the records line

`processed` is `copied_count + skipped_count + already_present_count`, as `processedCount()` computes it. Numbers use the locale format.

The summary of an optional row depends on its state:

| State | Summary |
|-------|---------|
| Copying, Waiting, Paused, Failed, or Abandoned after it started | "{processed} of {source_total}" when `source_total` is a number above zero, "{processed} copied" otherwise |
| Not started | "0 of {source_total}" when `source_total` is a number above zero, nothing otherwise |
| Done | Only the skipped count, since the copy is complete |
| Abandoned before it started | Nothing |

Every summary that shows a count appends ", {skipped} skipped" when `skipped_count` is above zero, and a Done row shows "{skipped} skipped" on its own. The counts stay in Details for every row.

`MigrationOverview` adds one records line over the optional categories: `DataMigrationStore.optionalRecords` sums `processed` over every optional row. The total adds each row's `source_total`, or its `processed` count when it has none, so the total is never below what was processed. A `source_total` of 0 is a total: an empty category counts as having one.

| Optional rows | Line |
|---------------|------|
| Every row has a total | {processed} of {total} records |
| Some row has no total | {processed} of at least {total} records |
| No row has a total, and something was processed | {processed} records copied |
| No row has a total, and nothing was processed, or every total is 0 and nothing was processed | No line |

### Category actions

The row header shows a button for each action in the category's `available_actions`, in the order Start, Resume, Pause, Retry, Abandon. Each is an `ActionButton size="sm"` with the id `migration-category-{categoryId}-{action}` and the accessible name "{Action} {label}", such as "Pause Event log". Every action, Abandon included, uses the default variant, so a list of outstanding categories shows no red until an abandon is being confirmed. Each button sits in `PermissionGate` and is disabled, with "You don't have permission to {action} migration categories." in the tooltip, when the user may not call the action's route.

ServiceControl decides which actions a category offers. Its current rules, for orientation:

| Category | Actions |
|----------|---------|
| Not started | Start and Abandon, or only Abandon when this version cannot copy it |
| Copying or Waiting | Pause and Abandon, and Resume too when the copier stopped on an error. Pausing a Waiting category takes it out of the queue, so the copier moves on to the next one |
| Paused | Resume and Abandon |
| Failed | Retry and Abandon, or only Abandon when the category cannot be retried, such as the event log |
| Done or Abandoned | None |

No category offers an action while the migration is cancelling or finished.

What each button does:

- Start appears only on a category that ServiceControl has not started. Start, on a category without `copy_range`, starts it at once. On a category with `copy_range`, it opens the start dialog to pick the day it copies from (see "The start dialog").
- Pause, Resume and Retry run at once. Retry copies a Failed category again from the start and keeps its date.
- Abandon confirms in place. The row's action buttons give way to an `InlineConfirm` below the row header, with the heading "Abandon {label}?", the body "The records it copied stay in the SQL database, and the rest are not copied. Abandon is final: nothing copies this category again.", and the buttons "Yes, abandon it" and "Don't abandon". Focus moves to its heading. "Don't abandon" or Escape restores the buttons and returns focus to Abandon. The confirmation shows only while the category still lists `abandon`. When a poll removes it, for example because the category finished or another administrator cancelled, the confirmation closes, and focus moves to the row heading if it was inside the confirmation.

After a successful action, focus moves to the row heading, because the button that was used unmounts. After a failure, focus returns to the button when it is still there and enabled, and moves to the heading otherwise. Closing the start dialog without starting returns focus to Start.

The store sends each request through `dataMigrationClient`, which posts to `migration/categories/{categoryId}/{action}` with the id URL-encoded. The store treats any 2xx as success and refreshes. It keeps no optimistic state. Every action of the store (the five category actions, `startFrom`, Cancel and acknowledge) returns `{ ok: true }` or `{ ok: false, status, reason }`, where `status` is null after a network error and `reason` is null after a 403. The store shows no toasts. The component that started the action shows the toasts below from that result, uses it to place focus, and shows a refusal inside a dialog. `showActionFailure` in `migrationToasts.ts` maps a failed result to its toast, so `CategoryRow`, `CancelMigrationSection` and `AcknowledgeMigrationSection` show the same failure toasts. The store tracks every running request by action and category, so requests that overlap do not clear each other, and `isInFlight(action, categoryId)` puts that button in its `loading` state until its own request returns.

- A successful Abandon shows the success toast "Category abandoned" with "{label} is abandoned. The records it copied stay in the SQL database." Start, Pause, Resume and Retry show no toast, because the row shows the new state.
- A successful Cancel shows the success toast "Migration cancelled".
- A successful acknowledge shows the success toast "Migration marked complete".
- A 409 refreshes the status and shows an info toast with the server's reason, or "The migration changed before the request arrived." when it has none. The title is "Could not {action} {label}", "Could not cancel the migration" or "Could not mark the migration complete".
- A network error, and any 5xx except 501, refresh the status. A network error shows the error toast "ServiceControl could not be reached. Try again." under the same title.
- Any other failure shows an error toast with the server's reason, or "ServiceControl did not accept the request. Try again."
- A 403 shows only the "Forbidden" toast that `authFetch` raises.

The start dialog shows its own failures inside the dialog (see "The start dialog").

### Progress, percentage and time left

`source_total` is ServiceControl's estimate of the rows inside a category's date range. ServiceControl takes it when the category first starts, from an index count or collection statistics, and takes it again on the next run after a date change that makes the category read again. It sends no total for a category without a cheap count, or while the index it counts is stale.

`categoryPercent(category)` in `resources/DataMigration.ts` is:

- absent unless `source_total` is a number above zero
- 100 when the operator state is Done, because rows that expire before the copy reaches them can leave a finished category below its estimate
- otherwise `min(100, floor((copied_count + skipped_count + already_present_count) / source_total * 100))`

The row renders the `ProgressBar` (`role="progressbar"` with `aria-valuemin`, `aria-valuemax`, `aria-valuenow` and `aria-valuetext`) only when the percentage is present and the category is neither Done nor Abandoned. The counts in Details render either way.

`rows_per_second` is the copier's rate over the current run, measured in memory by ServiceControl and sent only for the category it is running. ServiceControl sends no rate before the first committed batch of a run. `DataMigrationStore.timeLeftFor(category)` returns `(source_total - processed) / rows_per_second` seconds. It returns undefined when:

- the category is not Copying, or the copier is not running it
- `source_total` or `rows_per_second` is absent or zero
- the processed count has reached the total

The row shows "About {duration} left" next to the percentage, "Less than a minute left" under a minute, and nothing when the store returns undefined. Rows cost differently per category, so the running category's rate gives no estimate for the others, including those that have not started. The text has no live region of its own, so screen readers are not interrupted on every poll.

## Copy dates

A background category with a window, such as the event log or archived and resolved failed messages, has a copies-from date: rows older than it are not copied. The administrator picks the date when they start the category. The default is the earliest date ServiceControl accepts, one retention period before the current UTC day. After the start, an administrator moves the date in either direction until the whole background copy is finished.

The copy walks each background category from the newest row to the oldest, and never reads a row twice. A later date stops the walk sooner and keeps the rows already copied. An earlier date continues the walk from where it stopped and reopens a Done category.

### Where it shows

`CategoryCopiesFrom` renders on an optional category row when the category has `copy_range`, below the progress bar. That field alone decides it. ServiceControl sends it only for categories with a window. Other optional categories, required categories, rows without a `kind`, and every category from a ServiceControl that predates the field have no `copy_range`, so they show no section and need no version check. The section is not on the Dashboard banner, the nav item or the required rows.

The section is a `<dl>` with a "Copies from" row. The row passes `show-progress="false"`, so the "Progress" sentence below shows in the row's Details instead. Each date is a `<time datetime>` whose tooltip shows both zones. At phone width each label stacks above its value, and the button wraps below the date.

In the tables below, `{date}` is `formatCopiesFrom(iso, zone)`: the app's default `formatDate` format in the active zone, without the time when the instant is midnight in that zone, such as "Thursday, October 1, 2026" or "Wednesday, November 4, 2026 1:12 AM".

"Copies from" row:

| Category and `copy_range` | Text |
|---------------------------|------|
| Abandoned, without `started_at` | Nothing: abandoned before it started |
| No `lower_bound`, because the category has not started, with `earliest` | Chosen when it starts (default {earliest}) |
| No `lower_bound`, without `earliest` | Chosen when it starts |
| `lower_bound: date` | {copies_from} |
| `lower_bound: none` | No limit: everything RavenDB holds |

ServiceControl reports `lower_bound: none` for a category abandoned before it started, because abandoning creates its checkpoint row without a start time. The row checks `started_at` first, so it does not claim that such a category copies everything.

Progress sentence, matched from the top; "older" compares instants, and "walking" means `stored_state` is `inProgress` or `paused`:

| Category | Text |
|----------|------|
| Not started | No sentence |
| Copying or Waiting, `inProgress`, no `copied_back_to` | Starting with the newest records. |
| Copying, Waiting or Paused, no `copied_back_to` | No sentence |
| Copying or Waiting, walking, `lower_bound: date`, `copied_back_to` older than `copies_from` | Copied back to {copied_back_to}. Done when the copy next runs. |
| Paused, walking, `lower_bound: date`, `copied_back_to` older than `copies_from` | Copied back to {copied_back_to}. Done when it is resumed. |
| Copying, Waiting or Paused, walking, `lower_bound: date` | Copied back to {copied_back_to}, stopping at {copies_from}. |
| Copying, Waiting or Paused, walking, `lower_bound: none` | Copied back to {copied_back_to}, continuing until RavenDB has nothing older. |
| Copying, Waiting or Paused, otherwise | Copied back to {copied_back_to}. |
| Done or Failed, with `copied_back_to` | Copied back to {copied_back_to}. |
| Abandoned, with `copied_back_to` | Copied back to {copied_back_to} before it was abandoned. |
| Done, Failed or Abandoned, no `copied_back_to` | No sentence |

A Waiting category with `stored_state: notStarted` has started, and waits for the copier to reach it. A retry also leaves a category in that state, with `copied_back_to` cleared.

The "Done when" rows cover a later date that the walk has already passed. The next run settles the category without reading, and "stopping at" a date newer than "copied back to" would contradict itself.

### Who can change a date

The section ends with at most one of these:

- a "Change date" button (`ActionButton size="sm"`, accessible name "Change date for {label}") when `copy_range.changeable` is true and `canChangeCopiesFromRoute` allows the PUT route
- "Only administrators can change this date." when `changeable` is true and the user may not call the PUT route
- a lock sentence when `changeable` is false

| `lock_reason` | Sentence | On the row |
|---------------|----------|-------------|
| `copyFinished` | The migration is finished, so this date can no longer change. | No; the overview says "Copy dates can no longer change." |
| `copyCancelling` | The migration is being cancelled, so this date can no longer change. | No; the overview says it |
| `categoryNotStarted` | This category has not started. Its start sets the date. | No; the "Copies from" row and the Start button say it |
| `categoryAbandoned` | This category is abandoned, so its date can no longer change. | Yes |
| `categoryFailed` | This category is Failed and cannot be retried, so its date can no longer change. | Yes |
| Any other value | This date cannot be changed now. | Yes |

A lock sentence takes precedence over the sentence for users without the route. Both are plain text in the flow of the row. A disabled button would leave the tab order, and `PermissionGate` gives its reason only in a tooltip. The row's actions and the overview's Cancel keep `PermissionGate`.

ServiceControl locks a Failed category that cannot be retried, such as the event log, with `categoryFailed`. A Failed category that can be retried accepts a date, stays Failed, and applies the date after a retry.

### The start dialog

Start on a category with `copy_range` opens `StartCategoryDialog` (`ModalDialog id="start-migration-category"`) in `<Teleport to="#modalDisplay">`.

- Heading: "{label}: start copying".
- Form: the date input `start-copies-from-day` with the label "Copy records from ({zone})". It opens on the day of `earliest` in the active zone. Its `min` is the day of `earliest` and its `max` the day of `latest`.
- Hints, referenced by `aria-describedby`: rows from before the start of the picked day are not copied; "Earliest date: {day}, one retention period ago. SQL deletes older records soon after they are copied.", with a link-style "Use {day}" button while another day is picked; the latest day, when ServiceControl first opened on SQL; and the instant that will be sent in local time and in UTC, with a note when the clamp to `earliest` applies.
- Validation, under the input with `aria-invalid="true"`: "Enter a date.", "Pick {earliest day} or later." or "Pick {latest day} or earlier." A category without `earliest` accepts an empty input.
- What happens, in a region with `aria-live="polite"`:
  - at the earliest date: "{label} copies every record from {date}, one retention period ago, starting with the newest records. That is everything RavenDB holds within the retention period."
  - at a later date: "{label} copies records from {date} to the newest, starting with the newest records. Older records are not copied."
  - without `earliest` and with no day picked: "{label} copies everything RavenDB holds, starting with the newest records."
  - always: "You can move the date in either direction until the whole background copy is finished."
  - while the copier runs: "The running copy stops and starts again to apply the start."
- Buttons: the primary "Start copying" and the secondary "Don't start".

While the request runs, "Don't start" is disabled, and Escape, the Close button and a click on the backdrop do not close the dialog (`ModalDialog` with `busy`), because the request can take up to 30 seconds and a refusal that arrives after the dialog closed would show nowhere.

The store's `startFrom(categoryId, copiesFrom)` posts `{ copies_from }`. The dialog sends `null` when the picked instant equals `earliest`, or when no day is picked, and the instant otherwise. For `null`, ServiceControl starts from its earliest date at the time of the request, so the start stays valid when `earliest` moves to the next UTC day between the last poll and the request.

A success closes the dialog, and focus moves to the row heading. A refusal keeps the dialog open, shows its text in a mounted `role="alert"` container, and moves focus to the date input.

| Response | Text |
|----------|------|
| 400, 404, 409 or 501 with `reason` | The `reason` |
| 403 | You don't have permission to start migration categories. |
| 500 to 599 except 501, or a network error | ServiceControl did not confirm the start, so the category may or may not have started. The page now shows the current state. |
| Any other status, or a refusal without `reason` | ServiceControl did not accept the request. Try again. |

A 409, a 5xx and a network error refresh the status. When the category no longer offers Start, the form gives way to "{label} can no longer be started. The page shows its current state." and a single "Close" button, which takes focus.

### The change dialog

"Change date" opens `ChangeCopiesFromDialog` (`ModalDialog id="change-copies-from"`) in `<Teleport to="#modalDisplay">`. It is a form dialog because `ConfirmDialog` takes only strings. The "What happens" text is the confirmation, and the primary button names the action.

- Heading: "{label}: change how far back to copy". The label leads, so a raw id never sits in the middle of a sentence.
- Current state: "It copies from {copies_from} ({zone})." followed by the row's progress sentence, or "It copies everything RavenDB holds."
- Form: a `<fieldset>`, always rendered, with the legend "Copy records from" and the date input `copies-from-day` with the label "Date ({zone})". Its `min` is the day of `earliest` and its `max` the day of `latest`, both in the active zone. When `accepts_no_lower_bound` is true, the fieldset also holds the radios "A date" and "No limit: everything RavenDB holds".
- Hints, referenced by `aria-describedby`: rows from before the start of the picked day are not copied; the earliest useful day and a link-style "Use {earliest day}" button, when `earliest` is present; the latest day, when ServiceControl first opened on SQL; and, for an edited valid day, the instant that will be sent in local time and in UTC, with a note when the clamp to `earliest` applies.
- Validation, only once the draft is edited, under the input with `aria-invalid="true"`: "Enter a date.", "Pick {earliest day} or later." or "Pick {latest day} or earlier."
- Buttons: the primary "Change date" and the secondary "Keep current date", because the page uses "Cancel" for the irreversible migration action. The primary reads "Change date and finish the migration" when the category is the last outstanding one and the walk has already reached the new date, because the migration finishes at the next run and dates lock after that. It shows `loading` while the request runs, which can take up to 30 seconds while ServiceControl stops the copy.

While the request runs, "Keep current date" is disabled, and Escape, the Close button and a click on the backdrop do not close the dialog. Otherwise Escape, "Keep current date" and "Close" close the dialog. Focus moves to the date input when the dialog opens. Focus returns to the button, or moves to the row heading when the button is gone, for example because the category locked while the dialog was open.

### Days and zones

The administrator picks a day, not a time. ServicePulse uses the zone from `useTimestampZone`, which the All Messages page sets and `AdaptiveTimestamp` follows. It sends the start of the picked day in that zone as an ISO UTC string, raised to `earliest` when it falls before it: `max(startOfDay, earliest)`.

`earliest` is a UTC midnight, so the start of the earliest day in a zone west of UTC falls before it. In UTC-5, "3 Nov" with `earliest` at `2026-11-04T00:00:00Z` is sent as `2026-11-04T00:00:00Z`, and the hint reads "3 Nov 2026, 19:00 local time".

"No start date" sends `null`. `earliest` and `latest` come from the response, never from the browser clock.

### Unedited draft

The dialog opens on the stored bound: the day of `copies_from` in the active zone, or "No start date" for `none`. The draft stays unedited until the administrator picks a different day or the other radio. While it is unedited, the primary button is disabled and no validation message shows. This holds even when the stored day is before `min`, which happens from the UTC day after the category started, because `earliest` moves forward each day.

Picking the stored bound's own day also leaves the draft unedited. The stored date is not always the start of its day in the active zone, for example when it was picked in the other zone or clamped to `earliest`. Sending the start of its day would then send an earlier instant and could reopen a Done category. The dialog therefore cannot move a date to the start of its own day, although the API accepts that change.

### What happens

"What happens" is a heading and a mounted region with `aria-live="polite"` that swaps its lines. `components/datamigration/copiesFrom.ts` builds the lines. The direction compares the picked day with the stored bound's day in the active zone. No start date counts as the earliest possible date, and the same day is no change.

- Unchanged: "This is the date it copies from. Pick another day to change it." The primary button stays disabled.
- Later: rows from before the new date are not copied, and rows already copied stay in SQL, including any from before the new date. A walking category stops at the new date, or is Done as soon as the copy runs again (as soon as it is resumed, when Paused) when the walk has already passed it. A Done category stays Done, and nothing more is copied or removed.
- Earlier: the walk continues past the old date back to the new one, without reading copied rows again. A category whose walk has not begun, such as one just retried, copies back to the new date when it starts. A Done category goes back to Copying, or Waiting while the copier is on another category, and continues from `copied_back_to`, unless the walk has already passed the new date, in which case it stays Done. When `earliest` is present, a line warns that RavenDB keeps deleting rows older than the retention period while the copy runs.

Lines added in either direction when they apply:

- A Failed category stays Failed until it is retried or abandoned, and the date applies after a retry.
- When `earliest` equals `latest`, every row RavenDB holds is past the retention period, so the only date left stops the copy at `latest`.
- A category that is not copyable takes the date once ServiceControl copies it.
- A running copy stops and starts again to apply the date.
- A Paused category applies the date when it is resumed.
- A copy stopped on an error starts again.
- The last outstanding category finishes the migration when it is Done, and no date can change after that. The primary button names the finish only for a Copying category, because a Paused one is not Done until it is resumed.

### While the dialog is open

The dialog reads the category from the store, so the 5 s poll updates it while the draft stays. It is not keyed on `version`, which changes with every committed batch.

When the polled bound differs from the bound the dialog opened with, a `role="status"` line reads "The date changed while this dialog was open. It now copies from {date}." (or "... everything RavenDB holds."), and an unedited draft follows the new bound. When the category becomes locked, the form and "What happens" give way to the lock sentence and a single "Close" button.

Two administrators can change the same date, and the last write wins. ServicePulse sends no `If-Match`, because `version` rises with every committed batch. The changed-underneath line shows a change made elsewhere, and ServiceControl records every change with both dates in the event log.

### After a change

`DataMigrationStore.changeCopiesFrom(categoryId, copiesFrom)` sends the PUT with `{ copies_from }` and tracks it as in flight under `isInFlight("copiesFrom", categoryId)` until it returns. It keeps no optimistic state.

A 200 refreshes the status. For `changed`, the dialog shows a success toast titled "Copy date changed", and `unchanged` shows none. `copiesFromChangedMessage` builds the message from the category before the PUT and after the refresh. The dialog closes, and focus returns to the button, or moves to the row heading when the button is gone. The toast message depends on the change:

| Change | Message |
|--------|---------|
| Later date | {label} copies from {date}. Records already copied stay in the SQL database. |
| Earlier date on a Done category that reopened and is copying | {label} copies back to {date} and is copying again. |
| Earlier date on a Done category that reopened and waits for the copier | {label} copies back to {date} and is waiting to copy again. |
| Earlier date | {label} copies back to {date}. |
| No start date | {label} copies everything RavenDB holds. |
| Category whose walk has not begun (`stored_state: notStarted`) | {label} copies from {date} when it starts. |
| Failed category | {label} copies from {date} after it is retried. |

A refusal keeps the dialog open and shows its text in a mounted `role="alert"` container above the footer. Refusals show no toast, and a 403 already has the toast from `authFetch`.

| Response | Text |
|----------|------|
| 400, 404, 409 or 501 with `reason` | The `reason` |
| 400 `ProblemDetails` | `detail`, else `title`, else "ServiceControl did not accept this date." |
| 404 without a body, from an older ServiceControl | This version of ServiceControl cannot change migration dates. |
| 409 without `reason` | The migration changed while this dialog was open, so the date did not change. |
| 403 | You don't have permission to change migration dates. |
| 500 to 599 except 501, or a network error | ServiceControl did not confirm the change, so the date may or may not have changed. The page now shows the current date. |
| Any other status | ServiceControl did not accept the change. Try again. |

A 409 refreshes the status, so the lock behind it shows in the dialog. A 5xx or a network error, such as a proxy timing out while the copy stops, leaves the outcome unknown. The store then refreshes the status, and the changed-underneath line shows the stored bound if it moved.

## Permissions

ServicePulse gates each control on its route with `canCall` and the `my/routes` manifest. When authentication is off or no manifest loads, gating fails open, and ServiceControl's answer decides.

| Route | `ApiRoutes` key | ServiceControl permission | Roles | Gates |
|-------|-----------------|---------------------------|-------|-------|
| `GET /api/migration` | `viewMigration` | `error:migration:view` | reader, writer, admin | The nav item, the banner, the page and the poll |
| `POST /api/migration/categories/{categoryId}/start` | `startMigrationCategory` | `error:migration:manage` | admin | Start |
| `POST /api/migration/categories/{categoryId}/pause` | `pauseMigrationCategory` | `error:migration:manage` | admin | Pause |
| `POST /api/migration/categories/{categoryId}/resume` | `resumeMigrationCategory` | `error:migration:manage` | admin | Resume |
| `POST /api/migration/categories/{categoryId}/retry` | `retryMigrationCategory` | `error:migration:manage` | admin | Retry |
| `POST /api/migration/categories/{categoryId}/abandon` | `abandonMigrationCategory` | `error:migration:manage` | admin | Abandon |
| `POST /api/migration/cancel` | `cancelMigration` | `error:migration:manage` | admin | Cancel |
| `POST /api/migration/acknowledge` | `acknowledgeMigration` | `error:migration:manage` | admin | Mark migration complete |
| `PUT /api/migration/categories/{categoryId}/copies-from` | `changeMigrationCopiesFrom` | `error:migration:manage` | admin | Change date |

ServiceControl sends `last_error` and `copier.last_error` only to callers with `error:migration:manage`, because the text can contain the RavenDB URL and data directory. Every caller gets `has_error`.

The User Permissions page under Configuration has a "Data migration" group after "Event log", with View, Start, Pause, Resume, Retry, Abandon, Cancel, Mark complete and Change dates. `groups` in `UserPermissions.vue` adds the group only while the primary reports 7.1.0 or later, so the page leaves it out for an older version and before the version loads. It does not read the migration store, so an instance without a migration still lists it.

## Polling

`useDataMigrationStoreAutoRefresh()` returns the store and drives the poll interval from `pollIntervalMs`. Every component that reads migration data calls it: `NavigationSideBar.vue`, `DataMigrationBanner.vue` and `DataMigrationView.vue`. The side bar is mounted on every view of the full layout, so the poll runs while the nav item is hidden.

The consumers share one poll. The shared auto-refresh counts its users: it starts with the first one, runs an immediate refresh for each later one, and stops with the last one that unmounts.

`pollIntervalMs` is 5000 while a migration is live and not finished, and 60000 for a finished migration, a failure, and before the first answer. It is 0 when `availability` is `forbidden`, `not-applicable` or `unsupported`. An interval of 0 stops the poll in `composables/autoRefresh.ts`, which keeps no timer, and a later positive interval starts it again while a consumer is mounted. The first refresh needs a positive interval, because `autoRefresh.ts` runs it only when it starts the poll.

Without a migration the store sends no request on a timer. A migration starts only while ServiceControl is stopped (`--start-data-migration`), so ServicePulse loses its connection first. The store refreshes when `ConnectionsAndStatsStore` reports that the connection to ServiceControl is back (`connectionState.unableToConnect` changes from true to false), and when the ServiceControl version changes. On a reconnect it first rereads the primary's version with `refreshServiceControlVersion` in `EnvironmentAndVersionsStore`, because the environment store refreshes only hourly. A ServiceControl upgrade to 7.1.0 or later also restarts it, so the same refresh replaces an `unsupported` answer from the old version or a 404. The connection check runs every 5 s, so a restart that ends between two checks goes unnoticed until the page reloads.

Each refresh gets a sequence number when it starts. The store applies the answer or the failure of the newest refresh only, and drops those of an older one, so a poll that answers late cannot undo what an action's refresh already showed. A refresh that was superseded returns once the newest refresh has settled.

## Event log

The Events page shows ServiceControl's migration events, category `Migration`, with the `faDatabase` icon. Selecting one opens the Data migration page. ServiceControl raises them when a category is started, paused, resumed, retried or abandoned, when the migration is cancelled, and for every changed date.

## Manual testing with mock scenarios

Start from the shared workflow in `docs/frontend/testing-basics.md`, then start the scenario:

```bash
VITE_MOCK_SCENARIO=data-migration npm run dev:mocks
```

The scenario starts in `copying`. On top of `serviceControlWithDataMigration`, which is `serviceControlWithMonitoring` with a primary that reports the minimum version, it serves `GET /api/migration`, the five category action routes, the cancel and acknowledge routes and the PUT route from a mock state. Every optional category that has started and can be copied gets a total in every scenario except `copying-without-totals` and `copying-missing-total`. Every other scenario answers `GET /api/migration` with phase `none`, so the nav item and the banner stay hidden there.

### Runtime helpers

```javascript
window.__dataMigration.getState()
window.__dataMigration.reset()
window.__dataMigration.setScenario("failed")
window.__dataMigration.setCategory("EventLog", { has_error: true })
window.__dataMigration.setSourceTotal("ArchivedAndResolvedFailedMessages", null)
window.__dataMigration.setActionResult("pause", { status: 409, outcome: "notAvailable", reason: "ArchivedAndResolvedFailedMessages is Paused, so pause is not available." })
window.__dataMigration.advance()
window.__dataMigration.setCopyRange("EventLog", { changeable: false, lock_reason: "categoryAbandoned" })
window.__dataMigration.setCopiedBackTo("ArchivedAndResolvedFailedMessages", "2026-11-16T00:00:00Z")
window.__dataMigration.setCopiesFromResult({ networkError: true })
window.__dataMigration.settle("ArchivedAndResolvedFailedMessages")
window.__dataMigration.removeRetention("ArchivedAndResolvedFailedMessages")
```

| Helper | Effect |
|--------|--------|
| `getState()` | Returns a copy of the mock state |
| `reset()` | Returns to the `copying` scenario |
| `setScenario(name)` | Replaces the status with a scenario from the table below |
| `setCategory(id, patch)` | Patches a category, then recomputes the counts, the phase and the actions |
| `setSourceTotal(id, total)` | Sets `source_total`, or removes it with `null` |
| `setActionResult(action, result)` | Makes every request for that action, on any category, answer with `{ status, outcome?, reason? }`; `null` restores the mock API |
| `advance()` | Runs one copy step: the running category copies a batch, its cursor moves back, it gets a rate, and it settles at its total; on `cancelling`, completes the cancel |
| `setCopyRange(id, range)` | Patches `copy_range`, or removes it with `null` |
| `setCopiedBackTo(id, iso)` | Moves `copied_back_to` |
| `setCopiesFromResult(result)` | Makes every PUT answer with `{ status, outcome?, reason? }`, or fail with `{ networkError: true }`; `null` restores the mock API |
| `settle(id)` | Settles a category as the next copy run would |
| `removeRetention(id?)` | Gives a category with a window, by default archived and resolved failed messages, no retention period: `accepts_no_lower_bound` true and no `earliest`, and a started category copies with no start date |

### Status scenarios

| Scenario | Purpose |
|----------|---------|
| `none` | No migration: 200 with phase `none` |
| `not-started` | No background category started; each offers Start and Abandon, and the two with a window are locked with `categoryNotStarted` |
| `waiting` | Four categories this version cannot copy: two started and waiting, two not started that offer only Abandon |
| `copying` | Default: ServiceControl has auto-started every optional category, with dates from the earliest accepted. Three are Done and archived and resolved failed messages runs with a rate. Every started optional category has a total |
| `copying-without-totals` | As `copying`, without `source_total` on any category |
| `copying-missing-total` | As `copying`, but archived and resolved failed messages has no total, so the overview reads "of at least" and the row reads "copied" |
| `paused` | Archived and resolved failed messages paused, with no rate |
| `cancelling` | Cancel requested, dates locked with `copyCancelling` |
| `failed` | Manager view: a Failed event log that offers only Abandon, locked with `categoryFailed` and showing `last_error`, and a Failed category that offers Retry |
| `failed-reader` | As `failed`, without `last_error` |
| `failed-while-copying` | As `copying`, but the event log is Failed and offers only Abandon, as in `failed` |
| `source-unreachable` | Manager view: copier stopped with an error, and the running category offers Pause, Resume and Abandon |
| `source-unreachable-reader` | As `source-unreachable`, without `copier.last_error` |
| `finished` | Finished with one category abandoned, dates locked with `copyFinished`, and no `acknowledge` listed |
| `finished-to-acknowledge` | As `finished`, with `acknowledge` in `available_actions`; a successful acknowledge answers with phase `none` |
| `finished-all-done` | Finished with every category Done; the mock lists `acknowledge`, as it does after any cancel or settle that finishes the migration |
| `not-supported` | 501 |
| `older-service-control` | 404 |
| `forbidden` | 403 |

### Manual checks

| Behavior | How to exercise it |
|----------|--------------------|
| Info banner and nav mark | The default scenario |
| Pause, resume and the paused banner | Click Pause on archived and resolved failed messages, then Resume |
| Start without a date, and the start dialog | `setScenario("not-started")`, then Start on group comments, which starts at once, and Start on the event log, which opens the dialog |
| Abandon | Click Abandon on a row and confirm |
| Retry | `setScenario("failed")`, then click Retry on archived and resolved failed messages |
| Cancel confirmation and the finished page | Click Cancel, confirm, then call `advance()` |
| Order of the list | `setScenario("failed-while-copying")`: the Failed row is above the Copying one and the Done rows follow, newest first |
| Counts and the records line | The default scenario, then `setScenario("copying-missing-total")` |
| Acknowledge | `setScenario("finished-to-acknowledge")`, click Mark migration complete and confirm; the page redirects to the root and the nav item goes away. The Dashboard banner shows "Data migration finished" until then |
| Percentage and time left | Call `advance()` a few times; `setSourceTotal(id, null)` hides both |
| Failed categories and their actions | `setScenario("failed")`, and `setScenario("failed-reader")` for the text without `last_error` |
| Warning for a Failed category while another copies | `setScenario("failed-while-copying")` |
| Warning banner for a stopped copier, and resuming it | `setScenario("source-unreachable")`, then click Resume on archived and resolved failed messages |
| Refused action | `setActionResult("pause", { status: 409, outcome: "notAvailable", reason: "ArchivedAndResolvedFailedMessages is Paused, so pause is not available." })`, then click Pause |
| Not applicable, unsupported and forbidden | `setScenario("not-supported")`, `setScenario("older-service-control")`, `setScenario("forbidden")` |
| Later date | Change date on archived and resolved failed messages and pick a later day |
| Earlier date that reopens a Done category | The fixtures put the event log's `earliest` on its stored day, so first call `setCopyRange("EventLog", { earliest: "2026-10-01T00:00:00Z" })`; then Change date on the event log and pick an earlier day; the banner count drops by one |
| Finishing case | Pick a day later than `copied_back_to` on the last outstanding category; the button reads "Change date and finish the migration", and `settle(id)` finishes the migration |
| Locked dates | `setScenario("not-started")`, `setScenario("cancelling")`, `setScenario("finished")`, `setScenario("failed")`, or `setCopyRange(id, { changeable: false, lock_reason: "categoryAbandoned" })` |
| No start date | `removeRetention()` |
| Refused or unconfirmed change | `setCopiesFromResult({ status: 409, outcome: "copyStillStopping", reason: "The background copy did not stop within 30 seconds, so the date was not changed. Try again." })` or `setCopiesFromResult({ networkError: true })` |
| Dates in both zones | Switch the timestamp zone on All Messages, then return to the page |

### Against a real ServiceControl

A check against a real ServiceControl needs a Debug build started with `SERVICECONTROL_MIGRATION_ALLOW_UNRELEASED=true` and a SQL database with seeded checkpoint rows. A background category that the build has no reader for shows the not-copyable note.

## Automated tests

### Test files

| File | Type | Description |
|------|------|-------------|
| `src/Frontend/src/stores/DataMigrationStore.spec.ts` | Component/unit | Availability, severity, poll intervals, the category order, the counts over all categories, the records line, category actions, cancel, acknowledge and their results, the start results, the PUT and its results, percentage, time left and `isLastOutstanding` |
| `src/Frontend/src/components/datamigration/migrationToasts.spec.ts` | Unit | The failure toast for each status, and none for a 403 |
| `src/Frontend/src/components/datamigration/copiesFrom.spec.ts` | Unit | Days and instants per zone, the clamp to `earliest`, direction, validation, the row texts, the lock sentences, the "What happens" lines and the changed-date toast message |
| `src/Frontend/src/composables/migrationDateFormat.spec.ts` | Unit | `formatCopiesFrom` in UTC and local time, and `formatDay` |
| `src/Frontend/src/resources/DataMigration.spec.ts` | Unit | Category labels and percentages |
| `src/Frontend/src/components/datamigration/migrationText.spec.ts` | Unit | The not-copyable notes and the phase sentences |
| `src/Frontend/src/components/datamigration/CategoryCopiesFrom.spec.ts` | Component | Row texts, including a category not started or abandoned before it started, the sentences in place of the button, and focus to the heading |
| `src/Frontend/src/components/datamigration/StartCategoryDialog.spec.ts` | Component | The default day, bounds, the lines, the sent date, refusals, the locked state and closing |
| `src/Frontend/src/components/datamigration/ChangeCopiesFromDialog.spec.ts` | Component | Focus, bounds, the unedited draft, the lines and labels, the sent instant, errors, the changed-underneath line and the changed-date toast |
| `src/Frontend/src/components/datamigration/DataMigrationMenuItem.spec.ts` | Component | Visibility, marks and the hidden state text |
| `src/Frontend/src/components/datamigration/DataMigrationBanner.spec.ts` | Component | Copy and severity per state, the link and the hidden states |
| `src/Frontend/src/views/DataMigrationView.spec.ts` | Component | Availability states, the stale-data line, the overview per phase, the one list and its order, required rows, the counts and the records line, progress ARIA, the percentage and time left rules, category actions and their permissions, the abandon, cancel and acknowledge confirmations, and focus after an action |
| `src/Frontend/src/components/InlineConfirm.spec.ts` | Component | The group and its heading, focus, confirm, cancel and Escape, loading, and the tone |
| `src/Frontend/src/components/ProgressBar.spec.ts` | Component | ARIA values, clamping and value text |
| `src/Frontend/src/components/StateBadge.spec.ts` | Component | Variants and button mode |
| `src/Frontend/src/components/PageBanner.spec.ts` | Component | Severity, `actionTo` as a path or a route location, and a role passed as an attribute |
| `src/Frontend/src/components/ModalDialog.spec.ts` | Component | Closing on Escape, the Close button, the backdrop and the footer function, and none of them while `busy` |
| `src/Frontend/src/components/EventLogItem.spec.ts` | Component | The `Migration` icon and navigation |
| `src/Frontend/test/specs/datamigration/menu-item.spec.ts` | Application | When the nav item shows, and its marks, including info once finished |
| `src/Frontend/test/specs/datamigration/dashboard-banner.spec.ts` | Application | The banner per state, including finished, and its link |
| `src/Frontend/test/specs/datamigration/viewing-migration-progress.spec.ts` | Application | The page per state, the order of the list, required rows, "x of y" and the records line, and progress as dates and the not-copyable note |
| `src/Frontend/test/specs/datamigration/starting-categories.spec.ts` | Application | One-click Start, the start dialog, its refusals and the locked state |
| `src/Frontend/test/specs/datamigration/pausing-and-resuming.spec.ts` | Application | Pause, Resume, Resume after the copier stopped on an error, and refused requests |
| `src/Frontend/test/specs/datamigration/retrying-and-abandoning.spec.ts` | Application | Retry, the abandon dialog, and a category abandoned before it started |
| `src/Frontend/test/specs/datamigration/cancelling-the-migration.spec.ts` | Application | The cancel confirmation and the finished page |
| `src/Frontend/test/specs/datamigration/acknowledging-the-migration.spec.ts` | Application | Acknowledge offered only when listed, the in-place confirmation, backing out, success removing the page, the nav item and the banner, and a refused request |
| `src/Frontend/test/specs/datamigration/changing-copy-dates.spec.ts` | Application | Later and earlier dates, locks, the finishing case, refusals and unconfirmed changes |
| `src/Frontend/test/specs/datamigration/service-control-version.spec.ts` | Application | The page and the nav item on each side of the minimum ServiceControl version |
| `src/Frontend/test/specs/datamigration/permissions.spec.ts` | Application | Denied routes, including the disabled acknowledge button and users who see dates but cannot change them, users with only some actions, and a manifest from a ServiceControl that predates the API, and the User Permissions group on each side of the minimum version |

The application specs share questions and actions under `test/specs/datamigration/questions/` and `test/specs/datamigration/actions/`. The mock modules have no spec of their own, because CI runs only the specs under `src` and `test/specs`. The store and application specs exercise the status helpers in `test/preconditions/dataMigration.ts` through the preconditions.

### Preconditions

Application specs start from `serviceControlWithDataMigration`, so the primary reports the minimum version, and build state with the preconditions in `test/preconditions/dataMigration.ts`. Each one is curried, so call it with parentheses, as in `driver.setUp(precondition.hasDataMigrationPaused())`.

- `hasNoDataMigration()` is a default in `serviceControlWithMonitoring` and in the `platformCapabilities` scenarios that build their own handler lists. Without a migration precondition, a spec logs an unhandled `GET migration` and the store becomes unreachable.
- Status: `hasDataMigrationStatus(status)`, `hasDataMigrationNotStarted()`, `hasDataMigrationWaiting()`, `hasDataMigrationCopying({ withTotals })`, `hasDataMigrationPaused()`, `hasDataMigrationCancelling()`, `hasDataMigrationFailedOptionalCategory({ reader })`, `hasDataMigrationFailedWhileCopying()`, `hasDataMigrationSourceUnreachable({ reader })` and `hasDataMigrationFinished({ abandoned })`. `hasDataMigrationStatus(createMigrationStatusFor("copying-missing-total"))` and `createMigrationStatusFor("finished-to-acknowledge")` build the scenarios with a missing total and with `acknowledge` listed.
- Other answers: `hasDataMigrationNotSupported()` (501), `hasOlderServiceControlWithoutMigration()` (404) and `hasDataMigrationForbidden()` (403).
- Actions: `hasDataMigrationActions()` records each request as `{ action, categoryId, body }` and changes a shared status, a cancel finishes on the next GET, and an acknowledge on a status that lists it answers with phase `none`. It offers and accepts the actions that ServiceControl's `MigrationCheckpointRules` gives for the phase, each category and a stopped copier, and refuses the others with the same outcomes. `hasDataMigrationActionFailing(action, status, body?)` refuses one action on every category, and `hasDataMigrationActionUnconfirmed(action, { status? })` answers with a 5xx, or fails with a network error when `status` is omitted.
- Dates: `hasDataMigrationCopyRanges(overrides)`, `hasDataMigrationCategoryWithoutRetention(categoryId?)`, `hasDataMigrationCopiesFromChanges()` (records each PUT and applies it as the API would), `hasDataMigrationCopiesFromRefused({ status, outcome, reason?, lockAs? })` and `hasDataMigrationCopiesFromUnconfirmed({ status? })`, which fails with a network error when `status` is omitted.
- Permissions: `hasAllowedRoutes(routes, roles?, serviceControlVersion?)`, registered after `hasAuthenticationEnabled()`, which answers 404 for the manifest. It answers the root with its own version, so the Data migration specs pass `minimumSCVersionForDataMigration`.

`test/mocks/data-migration-template.ts` loads the contract fixtures from `test/mocks/data-migration-contract/`. They are byte-identical copies of ServiceControl's `MigrationApiContractApprovals.*.approved.txt` files. When ServiceControl regenerates them, copy them again from `src/Frontend`:

```bash
for n in None NotStarted Waiting Copying Paused Cancelling Failed.manage Failed.reader Stopped.manage Stopped.reader Finished ActionOutcomes CopiesFromOutcomes; do
  cp <ServiceControl>/src/ServiceControl.UnitTests/ApprovalFiles/MigrationApiContractApprovals.$n.approved.txt test/mocks/data-migration-contract/$n.json
done
```

### Running automated tests

Use the shared commands in `docs/frontend/testing-basics.md`, then run these data migration specs:

```bash
npx vitest run src/stores/DataMigrationStore.spec.ts
npx vitest run src/components/datamigration src/views/DataMigrationView.spec.ts
npx vitest run test/specs/datamigration
```

## Key source files

| File | Purpose |
|------|---------|
| `src/Frontend/src/views/DataMigrationView.vue` | The page and its availability states |
| `src/Frontend/src/components/datamigration/MigrationOverview.vue` | Phase, its sentence and the copier error |
| `src/Frontend/src/components/datamigration/CategoryRow.vue` | One category in the list: a label, badge and Details for every category, and the summary and actions of an optional one |
| `src/Frontend/src/components/datamigration/CancelMigrationSection.vue` | The cancel section at the end of the page and its confirmation |
| `src/Frontend/src/components/datamigration/AcknowledgeMigrationSection.vue` | The acknowledge action inside the overview of a finished migration, and its confirmation |
| `src/Frontend/src/components/InlineConfirm.vue` | The in-place confirmation, with a danger and a neutral tone |
| `src/Frontend/src/components/ModalDialog.vue` | Shared dialog; `busy` blocks every way to close it while a request runs |
| `src/Frontend/src/components/datamigration/StartCategoryDialog.vue` | The dialog that starts a category with a date |
| `src/Frontend/src/components/datamigration/migrationText.ts` | State labels, phase sentences and the not-copyable notes |
| `src/Frontend/src/components/datamigration/CategoryCopiesFrom.vue` | The copy dates section of a row |
| `src/Frontend/src/components/datamigration/ChangeCopiesFromDialog.vue` | The dialog that changes a date |
| `src/Frontend/src/components/datamigration/copiesFrom.ts` | Date, zone, direction, validation, row texts, lock sentences, "What happens" helpers and the changed-date message |
| `src/Frontend/src/composables/migrationDateFormat.ts` | `formatCopiesFrom` and `formatDay`, which the components share |
| `src/Frontend/src/components/datamigration/DataMigrationMenuItem.vue` | The nav item and its severity mark |
| `src/Frontend/src/components/datamigration/DataMigrationBanner.vue` | The Dashboard banner |
| `src/Frontend/src/stores/DataMigrationStore.ts` | Availability, severity, poll interval, permissions and actions |
| `src/Frontend/src/components/datamigration/dataMigrationClient.ts` | The ServiceControl routes the store calls |
| `src/Frontend/src/components/datamigration/migrationToasts.ts` | The failure toast for a category action, Cancel or acknowledge |
| `src/Frontend/src/components/datamigration/isDataMigrationSupported.ts` | The minimum ServiceControl version and the check against it |
| `src/Frontend/src/resources/DataMigration.ts` | Wire types, normalization, category labels and percentages |
| `src/Frontend/src/composables/useDataMigrationStoreAutoRefresh.ts` | The shared poll that each consumer calls, and its interval |
| `src/Frontend/src/components/NavigationSideBar.vue` | Hosts the poll and the nav item |
| `src/Frontend/src/components/PageBanner.vue` | Shared banner with `severity` and `actionTo` |
| `src/Frontend/src/components/ProgressBar.vue` | Shared progress bar with the ARIA values and an eased width |
| `src/Frontend/src/components/StateBadge.vue` | Shared state badge, also used by Platform health, with a fade-in on a new label and a colour transition |
| `src/Frontend/src/components/CollapsePanel.vue` | The CSS height and opacity transition for the Details panel and the acknowledge section |
| `src/Frontend/src/components/configuration/UserPermissions.vue` | The Data migration permissions group |
| `src/Frontend/test/preconditions/dataMigration.ts` | Preconditions and the shared status helpers |
| `src/Frontend/test/mocks/data-migration-state.ts` | The `window.__dataMigration` runtime helpers |
| `src/Frontend/test/mocks/scenarios/data-migration/data-migration.ts` | The `data-migration` scenario |
| `src/Frontend/test/mocks/data-migration-template.ts` | Typed loader for the contract fixtures |

## Troubleshooting

Use `docs/frontend/testing-basics.md` for shared troubleshooting.

### The nav item or the banner is missing

1. Check the `X-Particular-Version` header on the primary's root answer. A version older than 7.1.0, or one that has not loaded, hides both.
2. Check the answer to `GET /api/migration` in the browser's network panel.
3. Compare it with the availability table: phase `none`, 501, 404 and 403 hide both.
4. Check the manifest for `GET /api/migration`. A denied route hides both and stops the poll. A manifest without any migration route hides both and reports an older ServiceControl.
5. If both are missing after the migration finished, check whether the user marked it complete. ServiceControl then answers with phase `none`.

### The page shows a stale-data line

The last poll failed after an answer with a migration. The page keeps the last answer and polls every 5 s. Check that the primary ServiceControl instance is reachable.

### No percentage or time left

1. Check `source_total` on the category. Without it, or at zero, the row shows neither.
2. For the time left, check that the category is Copying, `copier.run_state` is `running`, `copier.current_category_id` names the category, and `rows_per_second` is above zero.
3. After a date change that makes a category read again, expect no total until the next run estimates it.

### No Mark migration complete button

1. Check the top-level `available_actions` in the answer. The section renders only when it lists `acknowledge`, which ServiceControl does when the phase is `finished` and the migration is not yet marked complete.
2. A disabled button means the manifest denies `POST /api/migration/acknowledge`.

### No action button on a row

1. Check the category's `available_actions`. The row offers only the actions ServiceControl lists, and none while the migration is cancelling or finished.
2. A disabled button means the manifest denies the action's route. Its tooltip names the action.

### No Change date button

1. Check `copy_range.changeable`. A locked category shows its lock sentence on the row. For a finished or cancelling migration the overview states it, and a category that has not started takes its date from Start.
2. Check the PUT route in the manifest. A user without it sees "Only administrators can change this date."
3. Check that the category has `copy_range`. A ServiceControl that predates the field sends none, and the section does not render.

### A date looks one day off

The page uses the timestamp zone chosen on the All Messages page. A local midnight and a UTC midnight are different instants, so one instant can fall on different days in the two zones. Hover a date to see both zones, or switch the zone on All Messages.

### Unexpected mock state

1. Run `window.__dataMigration.reset()`.
2. Reapply `setScenario(...)` and the other helpers.
3. Use `window.__dataMigration.getState()` to confirm the active mock state.
4. After `setScenario("forbidden")`, reload the page. The store stops polling after a 403, and the reload returns the mock to `copying`.

### Tests failing

1. Run the focused data migration specs listed above.
2. If a spec logs an unhandled `GET migration`, register a data migration precondition.
3. For a denied-route spec, register `hasAllowedRoutes(...)` after `hasAuthenticationEnabled()`.
4. If an application spec times out on a busy machine, rerun it alone before changing code. The application suite is sensitive to machine load.
