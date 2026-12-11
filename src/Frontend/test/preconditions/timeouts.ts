import type { SetupFactoryOptions } from "../driver";
import type { TimeoutDetails, TimeoutItem } from "@/resources/Timeout";
import type { RouteRef } from "@/composables/apiRoutes";
import { serviceControlMainInstance } from "../mocks/service-control-instance-template";
import { serviceControlVersionSupportingAllMessages } from "./platformCapabilities";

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
  pendingOperation: null,
};

export function createTimeout(overrides: Partial<TimeoutItem> = {}): TimeoutItem {
  return { ...timeoutTemplate, timeoutId: crypto.randomUUID(), ...overrides };
}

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
  items.forEach((t) => counts.set(pick(t), (counts.get(pick(t)) ?? 0) + 1));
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
      return Promise.resolve({ body: countBy(timeouts, (t) => (by === "endpoint" ? t.endpointName : t.sagaType)) });
    });
    driver.mockEndpointDynamic(`${url}timeouts`, "get", (u) => {
      const status = u.searchParams.get("status") ?? "all";
      const endpoint = u.searchParams.get("endpoint");
      const sagaType = u.searchParams.get("sagaType");
      const timeoutType = u.searchParams.get("timeoutType");
      const page = parseInt(u.searchParams.get("page") ?? "1");
      const perPage = parseInt(u.searchParams.get("perPage") ?? "50");
      const matching = timeouts.filter(
        (t) => (status === "all" || t.status === status) && (!endpoint || t.endpointName === endpoint) && (!sagaType || t.sagaType === sagaType) && (!timeoutType || t.timeoutType.toLowerCase().includes(timeoutType.toLowerCase()))
      );
      return Promise.resolve({ body: matching.slice((page - 1) * perPage, page * perPage), headers: { "Total-Count": String(matching.length) } });
    });
  };
