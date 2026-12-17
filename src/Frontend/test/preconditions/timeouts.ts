import type { SetupFactoryOptions } from "../driver";
import type { TimeoutDetails, TimeoutHistoryEntry, TimeoutItem } from "@/resources/Timeout";
import type { RouteRef } from "@/composables/apiRoutes";
import { serviceControlMainInstance } from "../mocks/service-control-instance-template";
import { serviceControlVersionSupportingAllMessages } from "./platformCapabilities";
import { serviceControlWithMonitoring as serviceControlWithMonitoringSetup } from "./serviceControlWithMonitoring";

const serviceControlUrl = () => window.defaultConfig.service_control_url;

export const hasTimeoutProtocol =
  (protocols = [{ name: "saga-timeouts", versions: ["1.0"] }]) =>
  ({ driver }: SetupFactoryOptions) => {
    driver.mockEndpoint(`${serviceControlUrl()}timeouts/protocol`, { body: { protocols } });
  };

export const hasNoTimeoutProtocol = ({ driver }: SetupFactoryOptions) => {
  driver.mockEndpoint(`${serviceControlUrl()}timeouts/protocol`, { status: 404, body: { title: "Not Found" } });
};

// Overdue badge: answers every list request with an empty page and the requested overdue total.
export const hasOverdueTimeoutCount =
  (overdue: number) =>
  ({ driver }: SetupFactoryOptions) => {
    driver.mockEndpointDynamic(`${serviceControlUrl()}timeouts`, "get", (url) => {
      const status = url.searchParams.get("status");
      return Promise.resolve({ body: [], headers: { "Total-Count": String(status === "overdue" ? overdue : 0) } });
    });
  };

// Makes the primary instance advertise my_routes_url and serves the allowed-route manifest, so route gating is on.
export const hasAllowedRoutes =
  (routes: RouteRef[]) =>
  ({ driver }: SetupFactoryOptions) => {
    const url = serviceControlUrl();
    driver.mockEndpoint(url, { body: { ...serviceControlMainInstance, my_routes_url: `${url}my/routes` }, headers: { "X-Particular-Version": serviceControlVersionSupportingAllMessages } });
    driver.mockEndpoint(`${url}my/routes`, { body: { roles: [], routes: routes.map((r) => ({ method: r.method, url_template: r.path })) } });
  };

const timeoutTemplate: TimeoutItem = {
  timeoutId: "3f6c1b0e-5a1d-4e0f-9c52-0d7e8a6b21c4",
  version: 1,
  status: "pending",
  endpointName: "Sales",
  sagaType: "Sales.Sagas.OrderPolicy, Sales",
  sagaId: "b2a47d10-77c3-4f43-8d5c-6c1f0e9a3d55",
  timeoutType: "BuyersRemorseTimeout",
  dueUtc: "2099-01-01T09:42:00Z",
  requestedUtc: "2026-10-13T09:12:00Z",
  lastChangedUtc: "2026-10-13T09:12:00Z",
  canManage: true,
};

export function createTimeout(overrides: Partial<TimeoutItem> = {}): TimeoutItem {
  return { ...timeoutTemplate, timeoutId: crypto.randomUUID(), ...overrides };
}

export const createPendingOperation = (operationId: string, kind: "reschedule" | "cancel" | "trigger" = "reschedule") => ({ operationId, kind, requestedUtc: "2026-10-13T09:20:00Z" });

export function createTimeoutDetails(overrides: Partial<TimeoutDetails> = {}): TimeoutDetails {
  return {
    ...createTimeout(),
    correlationValue: "order-48213",
    controlQueue: "Sales.control",
    endpointProtocol: "saga-timeouts/1.0",
    payload: { contentType: "application/json", bytes: btoa(JSON.stringify({ orderId: "order-48213", remorseWindowMinutes: 30 })) },
    ...overrides,
  };
}

const countBy = (items: TimeoutItem[], pick: (t: TimeoutItem) => string) => {
  const counts = new Map<string, number>();
  items.filter((t) => pick(t)).forEach((t) => counts.set(pick(t), (counts.get(pick(t)) ?? 0) + 1));
  return [...counts].map(([name, count]) => ({ name, count }));
};

// Serves the list route the way ServiceControl does: status, filters, paging and the Total-Count header.
export const hasTimeouts =
  (timeouts: TimeoutItem[]) =>
  ({ driver }: SetupFactoryOptions) => {
    const url = serviceControlUrl();
    driver.mockEndpoint(`${url}timeouts/protocol`, { body: { protocols: [{ name: "saga-timeouts", versions: ["1.0"] }] } });
    driver.mockEndpointDynamic(`${url}timeouts/groups`, "get", (u) => {
      const by = u.searchParams.get("by");
      return Promise.resolve({ body: countBy(timeouts, (t) => (by === "endpoint" ? t.endpointName : (t.sagaType ?? ""))) });
    });
    driver.mockEndpointDynamic(`${url}timeouts`, "get", (u) => {
      const status = u.searchParams.get("status") ?? "all";
      const endpoint = u.searchParams.get("endpoint");
      const sagaType = u.searchParams.get("sagaType");
      const timeoutType = u.searchParams.get("timeoutType");
      const page = parseInt(u.searchParams.get("page") ?? "1");
      const perPage = parseInt(u.searchParams.get("perPage") ?? "50");
      const matching = timeouts.filter(
        (t) => (status === "all" || t.status === status) && (!endpoint || t.endpointName === endpoint) && (!sagaType || t.sagaType === sagaType) && (!timeoutType || t.timeoutType?.toLowerCase().includes(timeoutType.toLowerCase()))
      );
      return Promise.resolve({ body: matching.slice((page - 1) * perPage, page * perPage), headers: { "Total-Count": String(matching.length) } });
    });
  };

export interface TimeoutDetailsState {
  details: TimeoutDetails;
  history: TimeoutHistoryEntry[];
}

// Serves one timeout's details and history from mutable state, so a test can change what the next reload returns.
export const hasTimeoutDetails =
  (details: TimeoutDetails, history: TimeoutHistoryEntry[] = []) =>
  ({ driver }: SetupFactoryOptions) => {
    const url = serviceControlUrl();
    const state: TimeoutDetailsState = { details, history };
    driver.mockEndpoint(`${url}timeouts/protocol`, { body: { protocols: [{ name: "saga-timeouts", versions: ["1.0"] }] } });
    driver.mockEndpointDynamic(`${url}timeouts/${details.timeoutId}`, "get", () => Promise.resolve({ body: state.details }));
    driver.mockEndpointDynamic(`${url}timeouts/${details.timeoutId}/history`, "get", () => Promise.resolve({ body: state.history }));
    return state;
  };

export const hasNoTimeoutDetails =
  (timeoutId: string) =>
  ({ driver }: SetupFactoryOptions) => {
    const url = serviceControlUrl();
    driver.mockEndpoint(`${url}timeouts/protocol`, { body: { protocols: [{ name: "saga-timeouts", versions: ["1.0"] }] } });
    driver.mockEndpoint(`${url}timeouts/${timeoutId}`, { status: 404, body: { title: "Not Found" } });
    driver.mockEndpoint(`${url}timeouts/${timeoutId}/history`, { status: 404, body: { title: "Not Found" } });
  };

export interface TimeoutCommand {
  action: string;
  body: Record<string, unknown>;
}

// Records every command posted for the timeout and answers with the given status (202 with an operationId by default).
export const acceptsTimeoutCommands =
  (timeoutId: string, answer: { status: number; body?: Record<string, unknown> } = { status: 202, body: { operationId: "op-1" } }) =>
  ({ driver }: SetupFactoryOptions) => {
    const url = serviceControlUrl();
    const commands: TimeoutCommand[] = [];
    for (const action of ["reschedule", "trigger", "cancel", "forget"]) {
      driver.mockEndpointDynamic(`${url}timeouts/${timeoutId}/${action}`, "post", async (_u, _p, request) => {
        commands.push({ action, body: (await request.json()) as Record<string, unknown> });
        return { status: answer.status, body: answer.status === 204 ? undefined : (answer.body ?? {}) };
      });
    }
    return commands;
  };

export interface TimeoutOperationState {
  status: "pending" | "succeeded" | "rejected";
  reason?: string;
}

// Answers operation lookups from mutable state, so a test decides when the endpoint reports the outcome.
export const hasTimeoutOperation =
  (operationId: string, initial: TimeoutOperationState = { status: "pending" }) =>
  ({ driver }: SetupFactoryOptions) => {
    const state: TimeoutOperationState = { ...initial };
    driver.mockEndpointDynamic(`${serviceControlUrl()}timeouts/operations/${operationId}`, "get", () => Promise.resolve({ body: { ...state } }));
    return state;
  };

// Complete setup for the dev:mocks `timeouts` scenario: a list, details for each item, history, and commands that succeed after one pending poll.
export const scenarioTimeouts = async ({ driver }: SetupFactoryOptions) => {
  const url = serviceControlUrl();
  await driver.setUp(serviceControlWithMonitoringSetup);
  const now = Date.now();
  const timeouts = [
    createTimeout({ status: "pending", timeoutType: "BuyersRemorseTimeout", dueUtc: new Date(now + 12 * 60_000).toISOString() }),
    createTimeout({ status: "pending", endpointName: "Billing", sagaType: "Billing.Sagas.InvoicePolicy, Billing", timeoutType: "PaymentReminderTimeout", dueUtc: new Date(now + 3 * 3_600_000).toISOString() }),
    createTimeout({ status: "overdue", endpointName: "Billing", sagaType: "Billing.Sagas.InvoicePolicy, Billing", timeoutType: "PaymentReminderTimeout", dueUtc: new Date(now - 2 * 3_600_000).toISOString() }),
    createTimeout({ status: "failed", endpointName: "Shipping", sagaType: "Shipping.Sagas.ShipmentPolicy, Shipping", timeoutType: "ShipmentDelayedTimeout", dueUtc: new Date(now - 3_600_000).toISOString() }),
    createTimeout({
      status: "pending",
      canManage: false,
      cannotManageReason: "The endpoint's protocol version does not support remote changes. Upgrade the endpoint",
      endpointName: "Legacy",
      sagaType: "Legacy.Sagas.OldSaga, Legacy",
      timeoutType: "OldTimeout",
    }),
    // ServiceControl saw the cancellation but not the request.
    createTimeout({ status: "canceled", canManage: false, cannotManageReason: "The timeout is not pending", timeoutType: undefined, dueUtc: undefined, requestedUtc: undefined }),
  ];
  const byId = (id: string) => timeouts.find((t) => t.timeoutId === id);

  driver.mockEndpointDynamic(`${url}timeouts/:id`, "get", (_u, params) => {
    const item = byId(String(params.id));
    if (!item) return Promise.resolve({ body: { title: "Not Found" }, status: 404 });
    if (item.status === "canceled") return Promise.resolve({ body: { ...item, controlQueue: "Sales.control", endpointProtocol: "1.0" } });
    const payload = item.timeoutType === "OldTimeout" ? { contentType: "application/x-protobuf", bytes: "AAEC" } : createTimeoutDetails().payload;
    return Promise.resolve({ body: createTimeoutDetails({ ...item, payload }) });
  });
  driver.mockEndpointDynamic(`${url}timeouts/:id/history`, "get", (_u, params) => {
    const item = byId(String(params.id));
    if (item?.status === "canceled") return Promise.resolve({ body: [{ eventType: "canceled", version: item.version, sentUtc: item.lastChangedUtc }] });
    return Promise.resolve({ body: [{ eventType: "requested", version: item?.version ?? 1, sentUtc: item?.requestedUtc, dueUtc: item?.dueUtc }] });
  });
  for (const action of ["reschedule", "trigger", "cancel"]) {
    driver.mockEndpoint(`${url}timeouts/:id/${action}`, { method: "post", status: 202, body: { operationId: "op-1" } });
  }
  driver.mockEndpoint(`${url}timeouts/:id/forget`, { method: "post", status: 204, body: undefined });
  let polls = 0;
  driver.mockEndpointDynamic(`${url}timeouts/operations/:operationId`, "get", () => Promise.resolve({ body: { status: polls++ % 2 === 0 ? "pending" : "succeeded" } }));
  await driver.setUp(hasTimeouts(timeouts));
  return timeouts;
};
