# Frontend stores

## Applies to

- Requests and feedback: a change under `src/Frontend/src/stores/**` that adds a store, or adds or changes the ServiceControl requests a store sends or the feedback a user gets from a store action. A change must match both the path and the kind of change. Existing stores that call `serviceControlClient` directly or show toasts follow these rules when a change touches that code.
- Reading a store: a change under `src/Frontend/src/**` that adds or changes a component, view or composable that reads state or getters from a Pinia store.
- A change follows the rules of each scope it matches.

## Rules

### Requests and feedback

- A store must not show toasts or other user feedback; it must return a result that says whether the action succeeded and why it failed.
- The component that starts an action must show its toast from the store's result.
- When several components show the same toast for a result, they should share one helper next to them, such as `showActionFailure` in `components/datamigration/migrationToasts.ts`.
- A store should send its ServiceControl requests through a client for its area, such as `components/audit/auditClient.ts` or `components/datamigration/dataMigrationClient.ts`, rather than build routes with `serviceControlClient` itself.
- A client should own the routes and request bodies of its area and return the `Response` or the typed data, so the store keeps every decision about status codes, refreshes and in-flight state.

### Reading a store

- Code must read a store's state and getters through refs from `storeToRefs`, such as `const { response, canCancel } = storeToRefs(store)`, rather than through `store.x` or a `computed` that only returns `store.x`.
- Code must call the functions a store returns, such as `cancel` and `isInFlight`, on the store itself, because `storeToRefs` leaves functions out.

## Rationale

Several components call the same store action, and only the caller knows what its screen already shows: a dialog shows a refusal inline, while a row button needs a toast. A toast raised in the store cannot make that choice, and every store test has to mock it. A client per area keeps the routes in one file that tests can stub and reviewers can check against the ServiceControl API. The `Forbidden` toast that `authFetch` raises on a 403 covers every request, so it stays in `authFetch`. The [Data migration page](../frontend/data-migration-page.md) describes how the store, the client and the toasts divide the work in that area.

`storeToRefs` gives each piece of store state as a reactive ref without a wrapper per property, and the destructuring line lists the state a component depends on in one place. Views such as `HeartbeatsView.vue` and `DashboardView.vue` already read their stores this way.
