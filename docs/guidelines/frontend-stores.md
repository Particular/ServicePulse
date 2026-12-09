# Frontend stores

## Applies to

- Paths: `src/Frontend/src/stores/**`
- Changes: adding a store, or adding or changing the ServiceControl requests a store sends or the feedback a user gets from a store action.
- The guideline applies to a change that matches both. Existing stores that call `serviceControlClient` directly or show toasts follow it when a change touches that code.

## Rules

- A store must not show toasts or other user feedback; it must return a result that says whether the action succeeded and why it failed.
- The component that starts an action must show its toast from the store's result.
- When several components show the same toast for a result, they should share one helper next to them, such as `showActionFailure` in `components/datamigration/migrationToasts.ts`.
- A store should send its ServiceControl requests through a client for its area, such as `components/audit/auditClient.ts` or `components/datamigration/dataMigrationClient.ts`, rather than build routes with `serviceControlClient` itself.
- A client should own the routes and request bodies of its area and return the `Response` or the typed data, so the store keeps every decision about status codes, refreshes and in-flight state.

## Rationale

Several components call the same store action, and only the caller knows what its screen already shows: a dialog shows a refusal inline, while a row button needs a toast. A toast raised in the store cannot make that choice, and every store test has to mock it. A client per area keeps the routes in one file that tests can stub and reviewers can check against the ServiceControl API. The `Forbidden` toast that `authFetch` raises on a 403 covers every request, so it stays in `authFetch`. The [Data migration page](../frontend/data-migration-page.md) describes how the store, the client and the toasts divide the work in that area.
