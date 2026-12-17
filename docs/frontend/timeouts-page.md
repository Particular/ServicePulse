# Timeouts pages

The Timeouts area lists saga timeouts that endpoints report to ServiceControl and lets operators reschedule, trigger, cancel, or forget them. It is built against the ServiceControl timeout component API under `/api/timeouts`. The design of the feature across repositories is recorded outside this repository; this page describes how ServicePulse behaves.

## When the area is shown

The side bar item appears only when both conditions hold:

- `useAllowedRoutes` reports that the user may call `GET /api/timeouts` (`ApiRoutes.viewTimeouts`, permission `timeouts:view`).
- `GET /api/timeouts/protocol` lists the `saga-timeouts` protocol with a `1.x` version. A 404 or any other protocol means the component is not active and the item stays hidden.

`NavigationSideBar.vue` starts the protocol check once permissions are known and the user may view timeouts. `TimeoutsStore.ensureProtocol` caches the answer for the page session. A failed check other than 404 leaves the answer unknown, and the next call retries it.

A user who opens `/timeouts` directly without the protocol sees "Saga timeout management is not available".

The side bar badge shows the overdue count, read from the `Total-Count` header of `GET /api/timeouts?status=overdue&page=1&perPage=1` every five seconds. It ignores the filters of the overview.

## Overview

`TimeoutsView.vue` has four tabs: Pending, Overdue, Failed, and All. The tab is the `status` query parameter of the route, so a tab can be linked. Each tab shows its count, read from `Total-Count` with the current filters applied.

- Filters: endpoint and saga type are lists built from `GET /api/timeouts/groups?by=endpoint|sagaType`, each option with its count. Timeout type is a text filter. Changing a filter returns to page 1.
- Group by: None, Endpoint, or Saga type. A group shows its name and count, and selecting it applies the matching filter.
- Paging: 20 items per page with the shared pagination strip. The list refreshes every ten seconds.
- Status labels carry text, not only colour. A timeout with an operation in flight also shows "Operation pending".
- The tabs filter on `pending`, `overdue`, `failed`, and `all`. A row can also carry `canceled`, `triggered`, or `sagaCompleted`, which only the All tab lists. The details page can also show `forgotten`.
- ServiceControl omits fields it does not have. For example, a cancellation can arrive before the request that carries the timeout type and due time. The overview and details pages show "Unknown saga type", "Unknown saga instance", "Unknown timeout type", or "Not reported" in their place.

## Details

`TimeoutDetailsView.vue` loads `GET /api/timeouts/{id}` and its `/history`. The page shows the fields the API returns, the payload, the history, and the actions. The history titles are the event names that ServiceControl returns: `requested`, `rescheduled`, `canceled`, `triggered`, `changeRejected`, `sagaCompleted`, and `endpointStarted`. Any other name is titled "Unknown event".

### Payload

`TimeoutPayload.vue` decodes the base64 bytes as UTF-8 and shows the decoded text read-only for content types that `contentTypeParser` identifies as JSON or XML. The text is not reformatted, so numbers keep every digit. Every other content type, and bytes that are not valid UTF-8, show "The payload cannot be shown". In that case the page offers no payload edit, and a reschedule leaves the stored payload unchanged.

### Actions

`TimeoutActions.vue` offers Reschedule, Trigger now, Cancel timeout, and Forget. Each request sends `expectedVersion` with the version the page shows. Trigger now, Cancel, and Forget ask for confirmation.

| Response | Behavior |
|---|---|
| 204 | Forget only. The page returns to the overview. |
| 202 | The body carries `operationId`. The page polls `GET /api/timeouts/operations/{id}` every two seconds and disables the actions until the status is `succeeded` or `rejected`, then reloads the timeout. A rejection shows its reason. |
| 409 | The page reloads, shows the current version, and explains that the timeout changed. |
| 422 | The endpoint's protocol version cannot do the action. The page disables that action and asks for an endpoint upgrade. |
| 403 | The page reports the missing permission. |
| 404 | The page reports that the timeout no longer exists. |

An action is disabled, with the reason shown beside the buttons and as a tooltip (`PermissionGate`), when:

- permissions are not yet known, or the user may not call the action's route (`timeouts:manage`);
- the API reports `canManage: false` (not for Forget). The page shows `cannotManageReason` from the API, or "ServiceControl reports that this timeout cannot be managed." when the API sends none;
- an operation is pending (not for Forget);
- the endpoint answered 422 for that action.

Forget changes only ServiceControl's records, so it does not depend on the endpoint. It returns to the overview when it succeeds.

Reschedule reads the date and time as UTC. The due input is empty when the timeout has no due time, and Reschedule stays disabled until the user enters one. Editing the payload is offered only for JSON and XML. The page checks that the edited text is well formed and sends it with the stored content type as base64. Ill-formed text blocks the request. The edit starts from the stored text, and a reschedule omits the payload when the text is unchanged.

## Failed messages

A failed message whose headers include `NServiceBus.SagaTimeouts.TimeoutId` shows a "View timeout" link when the user may view timeouts and the protocol is reported. The headers come from the message that `MessageStore` already loads.

## Permissions

`apiRoutes.ts` maps each capability to a route, as for the other areas, and the User permissions page lists them under "Timeouts".

| Capability | Route | Permission |
|---|---|---|
| View | `GET /api/timeouts` | `timeouts:view` |
| Reschedule | `POST /api/timeouts/{id}/reschedule` | `timeouts:manage` |
| Trigger now | `POST /api/timeouts/{id}/trigger` | `timeouts:manage` |
| Cancel | `POST /api/timeouts/{id}/cancel` | `timeouts:manage` |
| Forget | `POST /api/timeouts/{id}/forget` | `timeouts:manage` |

## Testing

Run the area with mock data:

```bash
VITE_MOCK_SCENARIO=timeouts-available npm run dev:mocks
```

The scenario serves six timeouts. Five fall on the three tabs. The sixth was canceled before ServiceControl saw the request, so it omits the timeout type and dates and appears on the All tab. The timeout of endpoint `Legacy` has `canManage: false`, a `cannotManageReason`, and a payload that cannot be shown. Commands succeed after one pending poll.

The specs are in `src/Frontend/test/specs/timeouts/`, the store and helper specs sit next to their sources, and the preconditions are in `src/Frontend/test/preconditions/timeouts.ts`. For the shared workflow, see [Frontend testing and mocking basics](testing-basics.md). For the layout, check the overview and a details page at 375px, 768px, 1279px, and 1280px, as listed in [Navigation shell](navigation-shell.md).
